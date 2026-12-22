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
