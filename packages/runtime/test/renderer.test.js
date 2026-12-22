import test from 'node:test';
import assert from 'node:assert/strict';
import { assertRendererAdapter } from '../src/renderer.js';

test('accepts renderer adapters with render and optional dispose', () => {
  const adapter = { render: nodes => nodes, dispose() {} };
  assert.equal(assertRendererAdapter(adapter), adapter);
});

test('rejects invalid renderer adapter contracts', () => {
  assert.throws(() => assertRendererAdapter({}), /render/);
  assert.throws(() => assertRendererAdapter({ render() {}, dispose: true }), /dispose/);
});
