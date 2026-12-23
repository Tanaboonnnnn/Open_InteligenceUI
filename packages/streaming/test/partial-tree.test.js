import test from 'node:test';
import assert from 'node:assert/strict';
import * as streaming from '../src/index.js';
import { parseDocument } from '@open-inteligenceui/parser';
import { compileNodes } from '@open-inteligenceui/compiler';

test('preview exposes real nested structure before matching close without fabricating AST', () => {
  const parser = new streaming.IncrementalTreeParser();
  const first = parser.push('<Card title="x"><Text>hello');
  assert.equal(first.preview[0].kind, 'component');
  assert.equal(first.preview[0].complete, false);
  assert.equal(first.preview[0].children[0].complete, false);
  assert.deepEqual(first.preview[0].children[0].children, []);
  const second = parser.push('{"<fake>"}');
  assert.deepEqual(second.preview[0].children[0].children.map(node => node.kind), ['text', 'expression']);
  assert.equal(second.preview[0].children[0].children[0].value, 'hello');
  assert.equal(second.preview[0].children[0].children[1].source, '"<fake>"');
  assert.throws(() => compileNodes(second.preview, { components: { Card: { props: ['title'] }, Text: { props: [] } } }), /Unknown AST node/);
  const third = parser.push('</Text>');
  assert.equal(third.preview[0].children[0].complete, true);
  assert.equal(third.preview[0].complete, false);
  const fourth = parser.push('</Card>');
  assert.equal(fourth.preview[0].complete, true);
  assert.equal(fourth.preview[0].closingSpan.end.offset, '<Card title="x"><Text>hello{"<fake>"}</Text></Card>'.length);
  assert.deepEqual(parser.finish().nodes, parseDocument('<Card title="x"><Text>hello{"<fake>"}</Text></Card>').nodes);
});

test('old preview stays immutable, closed subtree identity reused, empty chunks unchanged', () => {
  const parser = new streaming.IncrementalTreeParser();
  const first = parser.push('<Card><Text />').preview;
  const second = parser.push('<Divider />').preview;
  assert.equal(first[0].children.length, 1);
  assert.equal(second[0].children.length, 2);
  assert.equal(first[0].children[0], second[0].children[0]);
  assert.ok(Object.isFrozen(first));
  assert.ok(Object.isFrozen(first[0].children));
  assert.ok(Object.isFrozen(first[0].props));
  assert.equal(parser.push('').preview, second);
  parser.push('</Card>');
  parser.finish();
});

test('completed tree matches recursive parser over every split including absolute attribute spans and Unicode', () => {
  const source = '🙂\r\n<Card title="a > b" value={user.name}><Text value={1 + 2}>é</Text><Divider /></Card> tail';
  const expected = parseDocument(source).nodes;
  for (let split = 0; split <= source.length; split++) {
    const parser = new streaming.IncrementalTreeParser();
    parser.push(source.slice(0, split));
    parser.push(source.slice(split));
    assert.deepEqual(parser.finish().nodes, expected, `split ${split}`);
  }
});

test('malformed complete tag or expression in open parent fails closed before preview mutation', () => {
  for (const bad of ['<Text a="x" a="y">', '<Text attr=oops>', '{}', '<Text></Text extra>']) {
    const parser = new streaming.IncrementalTreeParser();
    parser.push('<Card>');
    assert.throws(() => parser.push(bad));
    assert.deepEqual(parser.preview, []);
    assert.throws(() => parser.push('</Card>'), /failed/);
  }
  const incomplete = new streaming.IncrementalTreeParser();
  incomplete.push('<Card><Text>');
  assert.throws(() => incomplete.finish(), /incomplete/);
  assert.deepEqual(incomplete.preview, []);
});

test('total node/byte and nesting limits cover multiple frames and split surrogate pairs', () => {
  const nodes = new streaming.IncrementalTreeParser({ maxNodes: 1 });
  nodes.push('<Text/>');
  assert.throws(() => nodes.push('<Text/>'), /node count/);
  assert.deepEqual(nodes.preview, []);
  const bytes = new streaming.IncrementalTreeParser({ maxDocumentBytes: 4 });
  bytes.push('\ud83d'); bytes.push('\ude42');
  assert.equal(bytes.finish().nodes[0].value, '🙂');
  const denied = new streaming.IncrementalTreeParser({ maxDocumentBytes: 3 });
  denied.push('\ud83d');
  assert.throws(() => denied.push('\ude42'), /document size/);
  const depth = new streaming.IncrementalTreeParser({ maxDepth: 0 });
  assert.throws(() => depth.push('<Card><Text/>'), /depth/);
});

test('nested partial text never generates synthetic closing tags and EOF is exact', () => {
  const parser = new streaming.IncrementalTreeParser();
  parser.push('lead <Card>inside');
  assert.equal(parser.preview[1].complete, false);
  assert.equal(parser.preview[1].children.length, 0);
  parser.push('</Card> tail');
  const result = parser.finish();
  assert.equal(result.status, 'complete');
  assert.deepEqual(result.nodes, parseDocument('lead <Card>inside</Card> tail').nodes);
  assert.equal(parser.finish(), result);
  assert.throws(() => parser.push('after'), /closed/);
});

test('progressive stream publishes nested inert preview, applies interactive instructions only after EOF', async () => {
  const runtime = new (await import('@open-inteligenceui/runtime')).OpenUIRuntime();
  let applied = 0;
  const adapter = { apply(instructions) { applied++; return runtime.apply(instructions); }, get tree() { return runtime.tree; } };
  const previews = [];
  async function* source() { yield '<Card><Text>nested</Text>'; yield '<Button action="save" /></Card>'; }
  const result = await streaming.runProgressiveUIStream({
    source: source(), runtime: adapter, components: { Card: { props: [] }, Text: { props: [] }, Button: { props: ['action'] } },
    actions: ['save'], onPreview: update => {
      assert.equal(applied, 0);
      assert.equal(runtime.tree.length, 0);
      previews.push(update.preview);
    },
  });
  assert.equal(previews[0][0].complete, false);
  assert.equal(previews[0][0].children[0].children[0].value, 'nested');
  assert.equal(previews[1][0].complete, true);
  assert.equal(applied, 1);
  assert.equal(result.instructions[0].children[1].props.action, 'save');
  assert.equal(result.previews, 2);
});

test('progressive stream rejects a malformed final suffix without changing existing runtime', async () => {
  const runtime = new (await import('@open-inteligenceui/runtime')).OpenUIRuntime();
  runtime.apply([{ op: 'text', value: 'existing' }]);
  async function* source() { yield '<Card><Text>preview</Text>'; yield '</Wrong>'; }
  await assert.rejects(streaming.runProgressiveUIStream({ source: source(), runtime, components: { Card: { props: [] }, Text: { props: [] } } }));
  assert.deepEqual(runtime.tree, [{ op: 'text', value: 'existing' }]);
});

test('progressive stream abort during a blocked pull does not commit or publish late preview', async () => {
  const controller = new AbortController();
  const runtime = new (await import('@open-inteligenceui/runtime')).OpenUIRuntime();
  let release, ready, updates = 0;
  const waiting = new Promise(resolve => { ready = resolve; });
  const source = { [Symbol.asyncIterator]() { let first = true; return {
    next() { if (first) { first = false; return Promise.resolve({ done: false, value: '<Card>' }); }
      ready(); return new Promise(resolve => { release = resolve; }); },
    return() { return Promise.resolve({ done: true }); },
  }; } };
  const task = streaming.runProgressiveUIStream({ source, runtime, components: { Card: { props: [] } }, signal: controller.signal, onPreview: () => { updates++; } });
  await waiting;
  controller.abort();
  await assert.rejects(task, { name: 'AbortError' });
  release({ done: false, value: '</Card>' });
  await Promise.resolve();
  assert.equal(updates, 1);
  assert.deepEqual(runtime.tree, []);
});

test('progressive mode honors stricter compiler parse limits before any runtime commit', async () => {
  const runtime = new (await import('@open-inteligenceui/runtime')).OpenUIRuntime();
  let called = 0;
  const source = () => { called++; return (async function* () { yield '<Card><Text/></Card>'; })(); };
  const components = { Card: { props: [] }, Text: { props: [] } };
  for (const limits of [{ maxInputBytes: 4 }, { maxParseNodes: 1 }, { maxParseDepth: 0 }]) {
    await assert.rejects(streaming.runProgressiveUIStream({ source, runtime, components, limits }), /size|node count|depth/);
    assert.deepEqual(runtime.tree, []);
  }
  assert.equal(called, 3);
  await assert.rejects(streaming.runProgressiveUIStream({ source, runtime, components, limits: { maxParseNodes: NaN } }), RangeError);
  assert.equal(called, 3);
});

test('deterministic generated nested documents match recursive AST with arbitrary chunk partitions', () => {
  let seed = 0x549ea;
  const next = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
  const leaves = ['text', '🙂\r\n', '{"<literal>"}', '<Divider />', ' spaced '];
  function make(depth) {
    if (depth >= 3 || next(3) === 0) return leaves[next(leaves.length)];
    const tag = ['Card', 'Row', 'Text'][next(3)];
    const props = next(2) ? ' title="a>b" value={user.name}' : ' key="x"';
    const children = Array.from({ length: 1 + next(3) }, () => make(depth + 1)).join('');
    return `<${tag}${props}>${children}</${tag}>`;
  }
  for (let round = 0; round < 80; round++) {
    const source = Array.from({ length: 1 + next(3) }, () => make(0)).join('');
    const expected = parseDocument(source).nodes;
    for (let partition = 0; partition < 4; partition++) {
      const parser = new streaming.IncrementalTreeParser();
      let i = 0;
      while (i < source.length) { const end = Math.min(source.length, i + 1 + next(11)); parser.push(source.slice(i, end)); i = end; }
      assert.deepEqual(parser.finish().nodes, expected, `round ${round} partition ${partition}`);
    }
  }
});
