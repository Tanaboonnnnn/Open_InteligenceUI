import test from 'node:test';
import assert from 'node:assert/strict';
import { IncrementalParser, consumeStream, runUIStream, StreamParseError } from '../src/index.js';
import { MockProvider } from '../../providers/src/index.js';
import { OpenUIRuntime } from '../../runtime/src/index.js';
import { parseDocument } from '../../parser/src/index.js';

test('emits completed top-level components while retaining only unfinished suffix', () => {
  const parser = new IncrementalParser();
  const first = parser.push('<Card><Text>one</Text></Card><Car');
  assert.equal(first.nodes.length, 1);
  assert.equal(first.nodes[0].name, 'Card');
  assert.equal(first.pending, true);
  const second = parser.push('d title="two" />');
  assert.equal(second.nodes.length, 1);
  assert.equal(second.nodes[0].props.title.value, 'two');
  assert.equal(parser.finish().pending, false);
});

test('handles every possible two-chunk split of a nested element', () => {
  const source = '<Card title="x"><Text>hello</Text><Divider /></Card>';
  for (let split = 1; split < source.length; split++) {
    const parser = new IncrementalParser();
    const a = parser.push(source.slice(0, split));
    const b = parser.push(source.slice(split));
    const final = parser.finish();
    const nodes = [...a.nodes, ...b.nodes, ...final.nodes];
    assert.equal(nodes.length, 1, `split ${split}`);
    assert.equal(nodes[0].name, 'Card', `split ${split}`);
  }
});

test('handles expression braces and quoted greater-than characters in attributes', () => {
  const parser = new IncrementalParser();
  const result = parser.push('<Card title="a > b" value={user.profile.name}>ok</Card>');
  assert.equal(result.nodes.length, 1);
  assert.equal(result.nodes[0].props.value.source, 'user.profile.name');
});

test('rejects incomplete stream at finish and enforces buffer limit', () => {
  const parser = new IncrementalParser({ maxBufferBytes: 8 });
  assert.throws(() => parser.push('<Card>12345'), /buffer size/);
  const incomplete = new IncrementalParser();
  incomplete.push('<Card>');
  assert.throws(() => incomplete.finish(), StreamParseError);
});

test('consumes async chunks sequentially and supports abort', async () => {
  async function* chunks() { yield 'a'; yield 'b'; yield 'c'; }
  const seen = [];
  assert.deepEqual(await consumeStream(chunks(), { onChunk: async chunk => { seen.push(chunk); } }), { chunks: 3 });
  assert.deepEqual(seen, ['a', 'b', 'c']);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(consumeStream(chunks(), { signal: controller.signal }), { name: 'AbortError' });
});

test('pre-aborted sources are never pulled, even if they finish immediately', async () => {
  let pulls = 0;
  const source = { async *[Symbol.asyncIterator]() { pulls++; return; } };
  const controller = new AbortController(); controller.abort();
  await assert.rejects(consumeStream(source, { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(pulls, 0);
});

test('aborted source cannot publish a late chunk or report success', async () => {
  const controller = new AbortController();
  let release;
  const source = { async *[Symbol.asyncIterator]() { yield await new Promise(resolve => { release = resolve; }); } };
  const updates = [];
  const promise = runUIStream({ source, signal: controller.signal, runtime: new OpenUIRuntime(),
    components: { Card: { props: [] } }, onUpdate: update => updates.push(update) });
  await Promise.resolve();
  controller.abort();
  release?.('<Card />');
  await assert.rejects(promise, { name: 'AbortError' });
  assert.deepEqual(updates, []);
});

test('aborting a stalled source pull rejects promptly and requests iterator cleanup', async () => {
  const controller = new AbortController();
  let resolvePull;
  let returned = 0;
  const source = {
    [Symbol.asyncIterator]() {
      return {
        next: () => new Promise(resolve => { resolvePull = resolve; }),
        return: async () => { returned++; return { done: true }; },
      };
    },
  };
  const pending = consumeStream(source, { signal: controller.signal });
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  const outcome = await Promise.race([
    pending.then(() => 'success', error => error.name),
    new Promise(resolve => setTimeout(() => resolve('timed-out'), 100)),
  ]);
  resolvePull?.({ done: true });
  assert.equal(outcome, 'AbortError');
  assert.equal(returned, 1);
});

test('streams provider output through parser, compiler, and runtime with early updates', async () => {
  const provider = new MockProvider({ chunks: ['<Card title="one" key="one">', '<Text>hello</Text>', '</Card>', '<Card title="two" key="two" />'] });
  const runtime = new OpenUIRuntime(); const seen = [];
  const result = await runUIStream({
    provider, messages: [{ role: 'user', content: 'render' }], runtime,
    components: { Card: { props: ['title', 'key'] }, Text: { props: [] } },
    onUpdate: update => seen.push(update.tree.length),
  });
  assert.equal(result.tree.length, 2);
  assert.equal(result.updates, 2);
  assert.deepEqual(seen, [1, 2]);
});

test('streams host-supplied AsyncIterable without any provider or API key', async () => {
  async function* source() { yield '<Card title="host"'; yield ' />'; }
  const runtime = new OpenUIRuntime();
  const result = await runUIStream({ source: source(), runtime, components: { Card: { props: ['title'] } } });
  assert.equal(result.chunks, 2);
  assert.equal(runtime.tree[0].props.title, 'host');
  await assert.rejects(runUIStream({ source: source(), provider: new MockProvider(), runtime, components: {} }), /either source or provider/);
});

test('awaits update callbacks before consuming subsequent provider chunks', async () => {
  const order = [];
  const provider = new MockProvider({ chunks: ['<Card title="one" />', '<Card title="two" />'] });
  const runtime = new OpenUIRuntime();
  await runUIStream({ provider, messages: [], runtime, components: { Card: { props: ['title'] } }, onUpdate: async update => { order.push(`start-${update.update}`); await new Promise(resolve => setTimeout(resolve, 2)); order.push(`end-${update.update}`); } });
  assert.deepEqual(order, ['start-1', 'end-1', 'start-2', 'end-2']);
});

test('stream parser error offsets work without a Node Buffer global', () => {
  const original = globalThis.Buffer;
  try {
    globalThis.Buffer = undefined;
    const parser = new IncrementalParser();
    assert.throws(() => parser.push('<Card></Text>'), StreamParseError);
  } finally {
    globalThis.Buffer = original;
  }
});

test('abort before the deferred first pull never invokes iterator.next', async () => {
  const controller = new AbortController();
  let pulls = 0; let returned = 0;
  const source = { [Symbol.asyncIterator]() { return {
    next() { pulls++; return Promise.resolve({ done: true }); },
    return() { returned++; return Promise.resolve({ done: true }); },
  }; } };
  const pending = consumeStream(source, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(pulls, 0);
  assert.equal(returned, 1);
});

test('abort before deferred chunk handling does not invoke the callback', async () => {
  const controller = new AbortController();
  let handled = 0;
  const source = { [Symbol.asyncIterator]() { return {
    next() { return Promise.resolve({ value: 'late', get done() { queueMicrotask(() => controller.abort()); return false; } }); },
    return() { return Promise.resolve({ done: true }); },
  }; } };
  await assert.rejects(consumeStream(source, { signal: controller.signal, onChunk() { handled++; } }), { name: 'AbortError' });
  assert.equal(handled, 0);
});

test('streaming preserves tag-like text within child expressions at every split', () => {
  const source = '<Text>{"<Card>"}</Text>';
  for (let split = 0; split <= source.length; split++) {
    const parser = new IncrementalParser();
    const nodes = [...parser.push(source.slice(0, split)).nodes,
      ...parser.push(source.slice(split)).nodes, ...parser.finish().nodes];
    assert.equal(nodes.length, 1, `split ${split}`);
    assert.equal(nodes[0].name, 'Text');
    assert.equal(nodes[0].children[0].source, '"<Card>"');
  }
});

test('streaming does not split a top-level expression at tag-like text', () => {
  const source = '{"<Card>"}<Text>ok</Text>';
  for (let split = 0; split <= source.length; split++) {
    const parser = new IncrementalParser();
    const nodes = [...parser.push(source.slice(0, split)).nodes,
      ...parser.push(source.slice(split)).nodes, ...parser.finish().nodes];
    assert.equal(nodes.length, 2, `split ${split}`);
    assert.equal(nodes[0].type, 'Expression');
    assert.equal(nodes[0].source, '"<Card>"');
    assert.equal(nodes[1].name, 'Text');
  }
});


test('top-level text including whitespace is invariant at every two-chunk split', () => {
  const source = '<Text>A</Text> B <Text>C</Text> ';
  const expected = [['Component', 'Text'], ['Text', ' B '], ['Component', 'Text'], ['Text', ' ']];
  for (let split = 0; split <= source.length; split++) {
    const parser = new IncrementalParser();
    const nodes = [...parser.push(source.slice(0, split)).nodes, ...parser.push(source.slice(split)).nodes,
      ...parser.finish().nodes];
    assert.deepEqual(nodes.map(node => [node.type, node.type === 'Text' ? node.value : node.name]), expected, `split ${split}`);
  }
});

test('several complete top-level fragments and intervening text emit in one push', () => {
  const parser = new IncrementalParser();
  const result = parser.push('<Text>A</Text> B <Text>C</Text>');
  assert.deepEqual(result.nodes.map(node => node.type), ['Component', 'Text', 'Component']);
  assert.equal(result.pending, false);
});

test('pending fragment bound is invariant under grouping of complete fragments', () => {
  const source = '<Text>é</Text><Text>🙂</Text>';
  for (let split = 0; split <= source.length; split++) {
    const parser = new IncrementalParser({ maxBufferBytes: 17, maxChunkBytes: 128 });
    const nodes = [...parser.push(source.slice(0, split)).nodes,
      ...parser.push(source.slice(split)).nodes, ...parser.finish().nodes];
    assert.deepEqual(nodes.map(node => node.children[0].value), ['é', '🙂'], `split ${split}`);
  }
});

test('rejects oversized complete fragments, unfinished suffixes and input chunks independently', () => {
  assert.throws(() => new IncrementalParser({ maxBufferBytes: 9 }).push('<Text>é</Text>'), /buffer size/);
  assert.throws(() => new IncrementalParser({ maxBufferBytes: 9 }).push('<Text /><Text>abcde'), /buffer size/);
  assert.throws(() => new IncrementalParser({ maxBufferBytes: 100, maxChunkBytes: 8 }).push('<Text /><Text />'), /chunk size/);
  assert.throws(() => new IncrementalParser({ maxChunkBytes: 4 }).push('ééé'), /chunk size/);
});

test('rejects invalid resource limits rather than silently disabling a bound', () => {
  for (const invalid of [NaN, Infinity, -1, 0, 1.5, '10']) {
    assert.throws(() => new IncrementalParser({ maxBufferBytes: invalid }), RangeError);
    assert.throws(() => new IncrementalParser({ maxChunkBytes: invalid }), RangeError);
  }
});

test('a rejected chunk cannot commit preceding fragments or corrupt the accepted suffix', () => {
  const parser = new IncrementalParser({ maxBufferBytes: 20 });
  parser.push('<Text>');
  assert.throws(() => parser.push('ok</Text><Text>too much content in this suffix'), /buffer size/);
  const result = parser.push('ok</Text>');
  assert.equal(result.nodes.length, 1);
  assert.equal(result.nodes[0].children[0].value, 'ok');
  assert.equal(result.bufferedBytes, 0);
});

test('runUIStream enforces independent chunk size without publishing rejected input', async () => {
  const runtime = new OpenUIRuntime();
  const updates = [];
  async function* source() { yield '<Text /><Text />'; }
  await assert.rejects(runUIStream({ source: source(), runtime, components: { Text: { props: [] } },
    maxBufferBytes: 10, maxChunkBytes: 10, onUpdate: update => updates.push(update) }), /chunk size/);
  assert.deepEqual(updates, []);
  const accepted = await runUIStream({ source: source(), runtime, components: { Text: { props: [] } },
    maxBufferBytes: 10, maxChunkBytes: 32 });
  assert.equal(accepted.tree.length, 2);
});

test('invalid stream resource settings reject before invoking the host source factory', async () => {
  let called = 0;
  const factory = () => { called++; return (async function* () {})(); };
  for (const limits of [{ maxChunks: NaN }, { maxBufferBytes: Infinity }, { maxChunkBytes: 0 }]) {
    await assert.rejects(runUIStream({ source: factory, runtime: new OpenUIRuntime(), components: {}, ...limits }), RangeError);
  }
  assert.equal(called, 0);
});

test('stateful framing agrees at all split points for escaped quotes, nested braces and adjacent frames', () => {
  const source = 'lead {"<ignored>"} <Card title="a\\\" > b" value={{ nested: "}" }}><Text>{"<fake>\\\"}"}</Text></Card><Divider /> tail';
  const normalized = nodes => JSON.parse(JSON.stringify(nodes, (key, value) => key === 'span' ? undefined : value));
  const reference = parseDocument(source);
  assert.equal(reference.status, 'complete');
  const expected = normalized(reference.nodes);
  for (let i = 0; i <= source.length; i++) {
    const parser = new IncrementalParser();
    const nodes = [...parser.push(source.slice(0, i)).nodes, ...parser.push(source.slice(i)).nodes, ...parser.finish().nodes];
    assert.deepEqual(normalized(nodes), expected, `split ${i}`);
  }
  const one = new IncrementalParser();
  const nodes = [];
  for (let i = 0; i < source.length; i++) nodes.push(...one.push(source[i]).nodes);
  nodes.push(...one.finish().nodes);
  assert.deepEqual(normalized(nodes), expected);
});

test('split surrogate pair counts as four UTF-8 bytes, with exact retained byte count', () => {
  const parser = new IncrementalParser({ maxBufferBytes: 17 });
  const first = parser.push('<Text>\ud83d');
  assert.equal(first.bufferedBytes, 9);
  const second = parser.push('\ude42');
  assert.equal(second.bufferedBytes, 10);
  assert.equal(parser.push('</Text>').nodes[0].children[0].value, '🙂');
  // The accepted byte offset is the UTF-8 size of the concatenated text.
  parser.finish();
  assert.throws(() => parser.push(''), error => error instanceof StreamParseError && error.offset === 17);
});

test('malformed closing tag rejected without damaging staged scanner state', () => {
  const parser = new IncrementalParser();
  parser.push('<Card><Text>hello');
  assert.throws(() => parser.push('</Wrong></Card>'), /Mismatched closing tag/);
  assert.equal(parser.push('</Text></Card>').nodes[0].children[0].children[0].value, 'hello');
});

test('randomized partitions preserve complete parser output and exact UTF-8 suffix bounds', () => {
  const sources = [
    ' 🙂 pre <Card boolean title="right > left"><Text>{`literal < > { }`}</Text><Text>é</Text></Card> after ',
    '<Text a={ { b: "}" } } /><Text a=-12.5>\ud83d\ude42</Text>{true}<Text/>',
    '{ "\\"<tag>\\"" }<Card><Text attr="a\\\\b">\ud800</Text></Card>\udc00',
  ];
  const normalize = nodes => JSON.parse(JSON.stringify(nodes, (key, value) => key === 'span' ? undefined : value));
  let random = 1837;
  const next = () => (random = (Math.imul(random, 1664525) + 1013904223) >>> 0);
  for (const source of sources) {
    const direct = parseDocument(source);
    assert.equal(direct.status, 'complete');
    const expected = normalize(direct.nodes);
    for (let round = 0; round < 30; round++) {
      const parser = new IncrementalParser();
      const nodes = [];
      let index = 0;
      while (index < source.length) {
        const end = Math.min(source.length, index + 1 + next() % 7);
        const part = parser.push(source.slice(index, end));
        nodes.push(...part.nodes);
        // Empty chunks must never duplicate output or change pending size.
        const empty = parser.push('');
        assert.equal(empty.nodes.length, 0);
        assert.equal(empty.bufferedBytes, part.bufferedBytes);
        index = end;
      }
      nodes.push(...parser.finish().nodes);
      assert.deepEqual(normalize(nodes), expected);
      assert.throws(() => parser.push(''), error => error.offset === new TextEncoder().encode(source).length);
    }
  }
});

test('malformed and incomplete lexical constructs remain rejected for every split', () => {
  for (const source of ['<!--unsupported-->', '<Card></Wrong>', '<Card attr="unterminated', '<Text>{"unterminated}', '<Card><Text>', '<']) {
    for (let split = 0; split <= source.length; split++) {
      const parser = new IncrementalParser();
      assert.throws(() => { parser.push(source.slice(0, split)); parser.push(source.slice(split)); parser.finish(); }, Error, `split ${split}: ${source}`);
    }
  }
});

test('framing rejects nesting beyond the default document parser depth without retaining it', () => {
  const parser = new IncrementalParser();
  assert.throws(() => parser.push('<Card>'.repeat(66)), /Maximum parse depth/);
  assert.equal(parser.push('<Text />').nodes.length, 1);
  const deepest = new IncrementalParser();
  assert.equal(deepest.push('<Card>'.repeat(65) + '</Card>'.repeat(65)).nodes.length, 1);
});

test('raw UI stream caps accumulated source bytes across completed top-level fragments', async () => {
  const text = '<Text />';
  const runtime = new OpenUIRuntime();
  async function* source() { yield text; yield text; }
  await assert.rejects(runUIStream({ source: source(), runtime, components: { Text: { props: [] } }, maxDocumentBytes: 9 }), /document size/);
  assert.equal(runtime.tree.length, 1);
  const fresh = new OpenUIRuntime();
  async function* grouped() { yield text + text; }
  await assert.rejects(runUIStream({ source: grouped(), runtime: fresh, components: { Text: { props: [] } }, maxDocumentBytes: 9 }), /document size/);
  assert.equal(fresh.tree.length, 0);
});
