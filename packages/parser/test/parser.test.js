import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDocument, ParseError } from '../src/index.js';

test('parses nested and self-closing JSX elements with source spans', () => {
  const source = '<Card title="hello"><Text>world</Text><Divider /></Card>';
  const result = parseDocument(source);
  assert.equal(result.status, 'complete');
  assert.equal(result.nodes.length, 1);
  const card = result.nodes[0];
  assert.equal(card.type, 'Component');
  assert.equal(card.name, 'Card');
  assert.equal(card.props.title.value, 'hello');
  assert.equal(card.children[0].children[0].value, 'world');
  assert.equal(card.children[1].name, 'Divider');
  assert.equal(card.span.start.offset, 0);
  assert.equal(card.span.end.offset, source.length);
});

test('tracks source line and column across Unicode and CRLF text', () => {
  const source = 'สวัสดี\r\n<Card />';
  const result = parseDocument(source);
  const card = result.nodes.find(node => node.type === 'Component');
  assert.equal(card.span.start.line, 2);
  assert.equal(card.span.start.column, 1);
});

test('preserves mixed text and expression source without evaluating it', () => {
  const result = parseDocument('<Text count={user.count + 1}>Hi {user.name}</Text>');
  const node = result.nodes[0];
  assert.equal(node.props.count.type, 'Expression');
  assert.equal(node.props.count.source, 'user.count + 1');
  assert.equal(node.children[0].value, 'Hi ');
  assert.equal(node.children[1].type, 'Expression');
  assert.equal(node.children[1].source, 'user.name');
});

test('returns pending for incomplete streaming input', () => {
  const result = parseDocument('<Card><Text>still streaming');
  assert.equal(result.status, 'pending');
  assert.equal(result.nodes.length, 0);
  assert.equal(result.pending.offset, '<Card><Text>still streaming'.length);
  assert.equal(parseDocument('<Card></').status, 'pending');
});

test('rejects mismatched closing tags', () => {
  assert.throws(() => parseDocument('<Card></Text>'), ParseError);
});

test('rejects duplicate attributes', () => {
  assert.throws(() => parseDocument('<Card id="a" id="b" />'), /Duplicate attribute/);
});

test('does not accept declarations or arbitrary HTML fallback', () => {
  assert.throws(() => parseDocument('<script>alert(1)</script>'), /Unsupported element/);
});

test('enforces input, nesting, and AST node limits', () => {
  assert.throws(() => parseDocument('<Card />', { limits: { maxInputBytes: 3 } }), /Maximum input size/);
  assert.throws(() => parseDocument('<Card><Text /></Card>', { limits: { maxDepth: 0 } }), /Maximum parse depth/);
  assert.throws(() => parseDocument('<Card /><Text />', { limits: { maxNodes: 1 } }), /Maximum AST node count/);
  assert.throws(() => parseDocument('สวัสดี', { limits: { maxInputBytes: 5 } }), /Maximum input size/);
});

test('malformed-input corpus fails closed without executing embedded payloads', () => {
  const corpus = [
    '<script>alert(1)</script>', '<Card></Cardx>',
    '<Card {...props} />', '<Card><Text></Card></Text>', '<Card key="x" key="y" />',
  ];
  for (const input of corpus) {
    assert.throws(() => parseDocument(input), Error, input);
  }
  assert.equal(parseDocument('<Card a="unterminated>').status, 'pending');
});

test('bounded deterministic malformed corpus never exceeds configured input/node limits', () => {
  let seed = 0x12345678;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed; };
  const alphabet = '<>/{}"\' abcXYZ=.!';
  for (let sample = 0; sample < 300; sample++) {
    const length = random() % 80;
    let input = '';
    for (let i = 0; i < length; i++) input += alphabet[random() % alphabet.length];
    try { parseDocument(input, { limits: { maxInputBytes: 128, maxNodes: 32, maxDepth: 8 } }); }
    catch (error) { assert.ok(error instanceof Error); }
  }
});

test('invalid parser resource limits reject without coercion; zero remains restrictive', () => {
  for (const name of ['maxInputBytes', 'maxDepth', 'maxNodes']) {
    for (const value of [NaN, Infinity, -1, 1.5, '8']) {
      assert.throws(() => parseDocument('<Card />', { limits: { [name]: value } }), RangeError);
    }
  }
  assert.equal(parseDocument('', { limits: { maxInputBytes: 0, maxNodes: 0 } }).status, 'complete');
  assert.throws(() => parseDocument('<Card />', { limits: { maxNodes: 0 } }), /Maximum AST node count/);
});

test('opening and closing grammar can be validated without synthetic nodes', async () => {
  const { parseOpeningTag, parseClosingTag } = await import('../src/index.js');
  const open = parseOpeningTag('<Card title="x > y">');
  assert.equal(open.name, 'Card');
  assert.equal(open.props.title.value, 'x > y');
  assert.equal(open.selfClosing, false);
  assert.equal(open.span.end.offset, '<Card title="x > y">'.length);
  const close = parseClosingTag('</Card >');
  assert.equal(close.name, 'Card');
  assert.throws(() => parseOpeningTag('<Card a="x" a="y">'), /duplicate/i);
  assert.throws(() => parseClosingTag('</Card extra>'), /Expected >/);
  assert.throws(() => parseOpeningTag('<Card>tail'), /Unexpected content/);
  assert.throws(() => parseOpeningTag('<Card'), /Incomplete/);
});
