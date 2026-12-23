import test from 'node:test';
import assert from 'node:assert/strict';
import * as streaming from '../src/index.js';

test('incremental lexical tokens are emitted before the parent closes, with complete tag raw text', () => {
  const tokenizer = new streaming.IncrementalTokenizer();
  const first = tokenizer.push('<Card title="a > b"><Text>');
  assert.deepEqual(first.tokens.map(token => [token.type, token.name, token.raw]), [
    ['openTag', 'Card', '<Card title="a > b">'], ['openTag', 'Text', '<Text>'],
  ]);
  assert.equal(first.pending, true);
  const middle = tokenizer.push('hello{"<no>"}');
  assert.deepEqual(middle.tokens.map(token => [token.type, token.raw]), [['text', 'hello'], ['expression', '{"<no>"}']]);
  const last = tokenizer.push('</Text><Divider /></Card>');
  assert.deepEqual(last.tokens.map(token => [token.type, token.name]), [['closeTag', 'Text'], ['selfClosingTag', 'Divider'], ['closeTag', 'Card']]);
  assert.equal(last.pending, false);
  assert.deepEqual(tokenizer.finish().tokens, []);
});

test('all split positions, including Unicode surrogate halves, yield identical tokens and absolute UTF16 spans', () => {
  const source = ' 🙂\r\n<Card title="a\\\" > b" value={{ nested: "}" }}><Text>é{"<fake>"}\r\n</Text></Card><Divider /> tail ';
  function collect(chunks) {
    const tokenizer = new streaming.IncrementalTokenizer();
    const result = chunks.flatMap(chunk => tokenizer.push(chunk).tokens);
    return [...result, ...tokenizer.finish().tokens];
  }
  const expected = collect([source]);
  assert.equal(expected.map(token => token.raw).join(''), source);
  let offset = 0;
  const position = index => {
    const prefix = source.slice(0, index);
    return { offset: index, line: prefix.split('\n').length, column: index - prefix.lastIndexOf('\n') };
  };
  for (const token of expected) {
    assert.deepEqual(token.span.start, position(offset));
    offset += token.raw.length;
    assert.deepEqual(token.span.end, position(offset));
  }
  assert.equal(offset, source.length);
  for (let split = 0; split <= source.length; split++) {
    assert.deepEqual(collect([source.slice(0, split), '', source.slice(split)]), expected, `split ${split}`);
  }
  assert.deepEqual(collect(Array.from({ length: source.length }, (_, i) => source[i])), expected);
});

test('invalid push does not commit provisional tokens or position state', () => {
  const tokenizer = new streaming.IncrementalTokenizer();
  const first = tokenizer.push('<Card><Text>ok');
  assert.equal(first.tokens.length, 2);
  assert.throws(() => tokenizer.push('</Wrong></Card>'), /Mismatched closing tag/);
  const retry = tokenizer.push('</Text></Card>');
  assert.deepEqual(retry.tokens.map(token => token.raw), ['ok', '</Text>', '</Card>']);
  assert.equal(retry.tokens[0].span.start.offset, '<Card><Text>'.length);
  assert.equal(retry.tokens.at(-1).span.end.offset, '<Card><Text>ok</Text></Card>'.length);
});

test('EOF flushes exact text but never emits fabricated tags or trusts incomplete frames', () => {
  const tokenizer = new streaming.IncrementalTokenizer();
  assert.deepEqual(tokenizer.push('plain').tokens, []);
  const final = tokenizer.finish();
  assert.deepEqual(final.tokens.map(token => [token.type, token.raw]), [['text', 'plain']]);
  assert.equal(tokenizer.finish().tokens.length, 0);
  assert.throws(() => tokenizer.push('later'), /closed/);
  const incomplete = new streaming.IncrementalTokenizer();
  assert.equal(incomplete.push('<Card title="unfinished').tokens.length, 0);
  assert.throws(() => incomplete.finish(), /incomplete/);
});

test('tokenizer shares chunk, frame, depth and malformed-source rejection', () => {
  assert.throws(() => new streaming.IncrementalTokenizer({ maxChunkBytes: 3 }).push('<Text/>'), /chunk size/);
  assert.throws(() => new streaming.IncrementalTokenizer({ maxBufferBytes: 8 }).push('<Text>abc'), /buffer size/);
  assert.throws(() => new streaming.IncrementalTokenizer().push('<Card>'.repeat(66)), /depth/);
  assert.throws(() => new streaming.IncrementalTokenizer().push('<Text a="x" a="y"/>'), /Duplicate attribute/);
});

test('case-sensitive matching, unsupported declarations and limit rollback are preserved', () => {
  const tokenizer = new streaming.IncrementalTokenizer({ maxBufferBytes: 20 });
  assert.equal(tokenizer.push('<Card>').tokens[0].name, 'Card');
  assert.throws(() => tokenizer.push('</card>'), /Mismatched closing tag/);
  assert.throws(() => tokenizer.push('x'.repeat(20)), /buffer size/);
  const recovered = tokenizer.push('ok</Card>');
  assert.equal(recovered.tokens[0].raw, 'ok');
  assert.equal(recovered.tokens[0].span.start.offset, 6);
  assert.throws(() => new streaming.IncrementalTokenizer().push('<!-- comment -->'), /identifier/);
});
