import test from 'node:test';
import assert from 'node:assert/strict';
import { compileDocument, compileNodes, CompileError } from '../src/index.js';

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

test('invalid compiler resource limits reject even when input is incomplete', () => {
  for (const name of ['maxNodes', 'maxDepth', 'maxExpressionLength', 'maxProps', 'maxInputBytes', 'maxParseNodes', 'maxParseDepth']) {
    for (const value of [NaN, Infinity, -1, 1.5, '8']) {
      assert.throws(() => compileDocument('<Card title="x"', { components, limits: { [name]: value } }), RangeError);
    }
  }
});

test('direct AST compilation validates resource limits too', () => {
  assert.throws(() => compileNodes([], { components, limits: { maxNodes: NaN } }), RangeError);
});

test('resource props require literal opaque ids explicitly granted by the host', () => {
  const components = { Avatar: { props: { image: { type: 'resource', required: true } } } };
  const result = compileDocument('<Avatar image="avatar" />', { components, resources: ['avatar'] });
  assert.deepEqual(result.instructions[0].props.image, { kind: 'resource', id: 'avatar' });
  for (const source of ['<Avatar image="unknown" />', '<Avatar image={avatar} />', '<Avatar image="https://example.test/a" />']) {
    assert.throws(() => compileDocument(source, { components, resources: ['avatar'] }), /resource/i);
  }
  assert.throws(() => compileDocument('<Avatar image="avatar" />', { components }), /resource/i);
  assert.throws(() => compileDocument('<Avatar image="avatar" />', { components, resources: ['https://example.test/a'] }), /resource/i);
});

test('standalone expressions honor the same configured source-length cap as property expressions', () => {
  assert.throws(() => compileDocument('{user.name}', { components, limits: { maxExpressionLength: 3 } }), /Expression exceeds/);
  assert.equal(compileDocument('{1+2}', { components, limits: { maxExpressionLength: 3 } }).status, 'complete');
});

test('numeric overflow and action string-length contract fail closed', () => {
  const numberSchema = { Text: { props: { value: { type: 'number' } } } };
  assert.throws(() => compileDocument('<Text value=' + '9'.repeat(400) + ' />', { components: numberSchema }), /finite/);
  assert.throws(() => compileDocument('{1e999}', { components: {} }), /finite/);
  const actionSchema = { Button: { props: { action: { type: 'string', maxLength: 3 } } } };
  assert.throws(() => compileDocument('<Button action="long"/>', { components: actionSchema, actions: ['long'] }), /maximum length/);
});

test('reserved DOM or prototype props cannot be made model-writable by a permissive schema', () => {
  for (const prop of ['__proto__', 'constructor', 'prototype', 'dangerouslySetInnerHTML', 'ref', 'onClick']) {
    assert.throws(() => compileDocument(`<Text ${prop}="x" />`, { components: { Text: { props: [prop] } } }), /not allowed/);
  }
});
