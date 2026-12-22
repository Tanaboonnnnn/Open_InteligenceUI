import test from 'node:test';
import assert from 'node:assert/strict';
import { compileDocument, CompileError } from '../src/index.js';

const components = {
  Card: { props: ['title', 'key'], requiredProps: ['title'] },
  Text: { props: ['value'] },
  Button: { props: ['action', 'disabled'] },
};

test('compiles a registered component tree into serializable instructions', () => {
  const result = compileDocument('<Card title="Overview" key="main"><Text value={user.name} /><Button action="refresh" /></Card>', { components, actions: ['refresh'] });
  assert.equal(result.status, 'complete');
  assert.equal(result.instructions[0].op, 'component');
  assert.equal(result.instructions[0].key, 'main');
  assert.equal(result.instructions[0].children[0].props.value.kind, 'expression');
  assert.equal(result.instructions[0].children[1].props.action, 'refresh');
});

test('rejects unknown components and unknown props', () => {
  assert.throws(() => compileDocument('<Unknown />', { components }), /not registered/);
  assert.throws(() => compileDocument('<Card title="x" onclick="bad" />', { components }), /not allowed/);
});

test('rejects missing required props', () => {
  assert.throws(() => compileDocument('<Card />', { components }), /Required property/);
});

test('requires host-granted actions', () => {
  assert.throws(() => compileDocument('<Button action="delete-account" />', { components }), /not granted/);
});

test('rejects unsafe expressions before creating instructions', () => {
  assert.throws(() => compileDocument('<Text value={window.location} />', { components }), CompileError);
  assert.throws(() => compileDocument('<Text value={fetch("https://evil.test")} />', { components }), CompileError);
});

test('preserves pending status for incomplete streams', () => {
  assert.equal(compileDocument('<Card title="unfinished"', { components }).status, 'pending');
});

test('enforces compile depth, node, property, and expression limits', () => {
  assert.throws(() => compileDocument('<Card title="x"><Text /></Card>', { components, limits: { maxDepth: 0 } }), /Maximum compile depth/);
  assert.throws(() => compileDocument('<Card title="x" />', { components, limits: { maxNodes: 0 } }), /Maximum compile node count/);
  assert.throws(() => compileDocument('<Card title="x" key="k" />', { components, limits: { maxProps: 1 } }), /Maximum prop count/);
  assert.throws(() => compileDocument('<Text value={user.name} />', { components, limits: { maxExpressionLength: 3 } }), /Expression exceeds/);
});

test('validates typed property schemas, required values, ranges, and enums', () => {
  const typed = { Metric: { props: {
    label: { type: 'string', required: true, maxLength: 10 },
    value: { type: 'number', min: 0, max: 100 },
    tone: { type: 'string', enum: ['positive', 'negative'] },
  } } };
  assert.equal(compileDocument('<Metric label="CPU" value={42} tone="positive" />', { components: typed }).status, 'complete');
  assert.throws(() => compileDocument('<Metric value={42} />', { components: typed }), /Required property/);
  assert.throws(() => compileDocument('<Metric label={user.name} />', { components: typed }), /requires a string literal/);
  assert.throws(() => compileDocument('<Metric label="CPU" value="42" />', { components: typed }), /must be number/);
  assert.throws(() => compileDocument('<Metric label="CPU" value={101} />', { components: typed }), /exceeds its maximum/);
  assert.throws(() => compileDocument('<Metric label="CPU" value=101 />', { components: typed }), /exceeds its maximum/);
  assert.throws(() => compileDocument('<Metric label="CPU" value={42} tone="neutral" />', { components: typed }), /must be one of/);
});
