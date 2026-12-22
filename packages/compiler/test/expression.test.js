import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExpression, evaluateExpression, ExpressionError } from '../src/expression.js';

test('parses and evaluates arithmetic with precedence', () => {
  assert.equal(evaluateExpression(parseExpression('user.count + 2 * 3'), { user: { count: 4 } }), 10);
});

test('supports boolean logic and conditional expressions', () => {
  const ast = parseExpression('user.active && user.score >= 10 ? "yes" : "no"');
  assert.equal(evaluateExpression(ast, { user: { active: true, score: 12 } }), 'yes');
  assert.equal(evaluateExpression(ast, { user: { active: false, score: 12 } }), 'no');
});

test('supports nullish coalescing and safe own-property reads', () => {
  assert.equal(evaluateExpression(parseExpression('user.name ?? "Guest"'), { user: {} }), 'Guest');
});

test('rejects function calls, computed access, and parenthesized calls', () => {
  for (const source of ['alert(1)', 'user["name"]', 'fetch("https://bad")', 'user.name()']) {
    assert.throws(() => parseExpression(source), ExpressionError, source);
  }
});

test('rejects globals and prototype traversal', () => {
  for (const source of ['window.location', 'globalThis.secret', 'user.constructor', 'user.__proto__']) {
    assert.throws(() => parseExpression(source), ExpressionError, source);
  }
});

test('rejects non-plain data contexts and reads own properties only', () => {
  const data = Object.create({ secret: 'inherited' });
  data.visible = 'ok';
  assert.throws(() => evaluateExpression(parseExpression('visible'), data), /plain data objects/);
  assert.equal(evaluateExpression(parseExpression('visible'), { visible: 'ok' }), 'ok');
});

test('does not invoke getters supplied in expression data', () => {
  let invoked = false;
  const data = Object.defineProperty({}, 'secret', { enumerable: true, get() { invoked = true; return 'leak'; } });
  assert.throws(() => evaluateExpression(parseExpression('secret'), data), /Accessor properties/);
  assert.equal(invoked, false);
});

test('does not invoke coercion hooks on object values', () => {
  let invoked = false;
  const hostile = { valueOf() { invoked = true; return 7; }, toString() { invoked = true; return '7'; } };
  assert.throws(() => evaluateExpression(parseExpression('user.value + 1'), { user: { value: hostile } }), /cannot be coerced/);
  assert.equal(invoked, false);
});
