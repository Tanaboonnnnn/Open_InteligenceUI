import test from 'node:test';
import assert from 'node:assert/strict';
import { OpenUIRuntime, RuntimeError } from '../src/index.js';

const tree = (title = 'first') => [{ op: 'component', name: 'Card', key: 'card', props: { title }, children: [] }];

test('preserves state for stable keyed components across updates', () => {
  const runtime = new OpenUIRuntime();
  runtime.apply(tree());
  runtime.setState('card', 'expanded', true);
  runtime.apply(tree('updated'));
  assert.equal(runtime.getState('card', 'expanded', false), true);
  assert.equal(runtime.tree[0].props.title, 'updated');
});

test('resets state when keyed component identity changes', () => {
  const runtime = new OpenUIRuntime();
  runtime.apply(tree());
  runtime.setState('card', 'expanded', true);
  runtime.apply([{ ...tree()[0], key: 'other' }]);
  assert.equal(runtime.getState('other', 'expanded', false), false);
});

test('rejects duplicate sibling keys and excessive trees', () => {
  const runtime = new OpenUIRuntime({ limits: { maxNodes: 1 } });
  assert.throws(() => runtime.apply([...tree(), ...tree()]), /Maximum node count/);
  assert.throws(() => new OpenUIRuntime().apply([...tree(), ...tree()]), /Duplicate sibling key/);
});

test('dispatches only host-granted actions', async () => {
  const runtime = new OpenUIRuntime({ actions: { refresh: async input => ({ ok: input.id }) } });
  assert.deepEqual(await runtime.dispatch('refresh', { id: 7 }), { ok: 7 });
  await assert.rejects(runtime.dispatch('delete', {}), RuntimeError);
});

test('enforces action payload size limits', async () => {
  const runtime = new OpenUIRuntime({ actions: { save: () => true }, limits: { maxActionBytes: 4 } });
  await assert.rejects(runtime.dispatch('save', { name: 'long' }), /size limit/);
});

test('rejects action payload getters without invoking them', async () => {
  let invoked = false;
  const payload = Object.defineProperty({}, 'secret', { enumerable: true, get() { invoked = true; return 'no'; } });
  const runtime = new OpenUIRuntime({ actions: { send: () => true } });
  await assert.rejects(runtime.dispatch('send', payload), /accessors are forbidden/);
  assert.equal(invoked, false);
});

test('rejects cyclic, custom-prototype, and prototype-key action payloads', async () => {
  const runtime = new OpenUIRuntime({ actions: { send: () => true } });
  const cyclic = {}; cyclic.self = cyclic;
  await assert.rejects(runtime.dispatch('send', cyclic), /cycles/);
  await assert.rejects(runtime.dispatch('send', Object.create({ inherited: true })), /plain data objects/);
  const polluted = JSON.parse('{"__proto__":{"admin":true}}');
  await assert.rejects(runtime.dispatch('send', polluted), /Forbidden action input property/);
});

test('patches one keyed region and preserves its state', () => {
  const runtime = new OpenUIRuntime();
  runtime.apply(tree());
  runtime.setState('card', 'open', true);
  runtime.patch('card', { ...tree('patched')[0], children: [{ op: 'text', value: 'updated' }] });
  assert.equal(runtime.getState('card', 'open', false), true);
  assert.equal(runtime.tree[0].props.title, 'patched');
});

test('removes keyed regions and runs descendant cleanup', () => {
  const disposed = [];
  const runtime = new OpenUIRuntime({ onDispose: node => disposed.push(node.key ?? node.name) });
  runtime.apply([{ op: 'component', name: 'Card', key: 'parent', props: {}, children: [{ op: 'component', name: 'Text', key: 'child', props: {}, children: [] }] }]);
  runtime.remove('parent');
  assert.deepEqual(disposed, ['child', 'parent']);
  assert.equal(runtime.tree.length, 0);
});

test('calls cleanup when a keyed component disappears during full reconciliation', () => {
  const disposed = [];
  const runtime = new OpenUIRuntime({ onDispose: node => disposed.push(node.key) });
  runtime.apply(tree());
  runtime.apply([]);
  assert.deepEqual(disposed, ['card']);
});

test('does not double-dispose descendants when a keyed parent disappears', () => {
  const disposed = [];
  const runtime = new OpenUIRuntime({ onDispose: node => disposed.push(node.key) });
  runtime.apply([{ op: 'component', name: 'Card', key: 'parent', props: {}, children: [{ op: 'component', name: 'Text', key: 'child', props: {}, children: [] }] }]);
  runtime.apply([]);
  assert.deepEqual(disposed, ['child', 'parent']);
});

test('a rejected region patch has no cleanup side effects and preserves the original tree', () => {
  const disposed = [];
  const runtime = new OpenUIRuntime({ onDispose: node => disposed.push(node.key) });
  runtime.apply([{ op: 'component', name: 'Card', key: 'card', props: {}, children: [] }]);
  const invalid = { op: 'component', name: 'Other', key: 'card', props: {}, children: [
    { op: 'component', name: 'Text', key: 'duplicate', props: {}, children: [] },
    { op: 'component', name: 'Text', key: 'duplicate', props: {}, children: [] },
  ] };
  assert.throws(() => runtime.patch('card', invalid), /Duplicate sibling key/);
  assert.equal(runtime.tree[0].name, 'Card');
  assert.deepEqual(disposed, []);
});

test('preflight validates limits and duplicate keys without changing the runtime', () => {
  const runtime = new OpenUIRuntime({ limits: { maxNodes: 1 } });
  assert.throws(() => runtime.validate([...tree(), ...tree()]), /Maximum node count/);
  assert.throws(() => new OpenUIRuntime().validate([...tree(), ...tree()]), /Duplicate sibling key/);
  assert.deepEqual(runtime.tree, []);
});

test('independent region owners preserve siblings and dispose only removed owner', () => {
  const disposed = [];
  const runtime = new OpenUIRuntime({ onDispose: node => disposed.push(node.key) });
  const first = Symbol('first'); const second = Symbol('second');
  runtime.applyRegion(first, tree());
  runtime.applyRegion(second, [{ ...tree()[0], key: 'second' }]);
  runtime.setState('card', 'open', true);
  runtime.applyRegion(second, [{ ...tree('changed')[0], key: 'second' }]);
  assert.equal(runtime.getState('card', 'open', false), true);
  assert.deepEqual(runtime.tree.map(node => node.key), ['card', 'second']);
  assert.deepEqual(disposed, []);
  runtime.clearRegion(first);
  assert.deepEqual(runtime.tree.map(node => node.key), ['second']);
  assert.deepEqual(disposed, ['card']);
  runtime.clearRegion(first);
  assert.deepEqual(disposed, ['card']);
});

test('rejected region update does not replace previously accepted tree or owner', () => {
  const runtime = new OpenUIRuntime({ limits: { maxNodes: 1 } });
  const owner = Symbol('owner');
  runtime.applyRegion(owner, tree());
  assert.throws(() => runtime.applyRegion(owner, [...tree(), ...tree()]), /Maximum node count/);
  assert.deepEqual(runtime.tree.map(node => node.key), ['card']);
  runtime.clearRegion(owner);
  assert.deepEqual(runtime.tree, []);
});

test('owner-scoped reconciliation never transfers nested keyed state between identical document shapes', () => {
  const disposed = [];
  const runtime = new OpenUIRuntime({ onDispose: node => disposed.push(node.props?.title ?? node.key) });
  const first = Symbol('first'); const second = Symbol('second');
  const doc = title => [{ op: 'component', name: 'Box', props: {}, children: [
    { op: 'component', name: 'Card', key: 'shared', props: { title }, children: [] },
  ] }];
  runtime.applyRegion(first, doc('first'));
  runtime.setRegionState(first, 'shared', 'selection', 'FIRST');
  runtime.applyRegion(second, doc('second'));
  assert.throws(() => runtime.getState('shared', 'selection', null), /ambiguous/);
  assert.equal(runtime.getRegionState(second, 'shared', 'selection', 'SECOND'), 'SECOND');
  runtime.clearRegion(first);
  assert.equal(runtime.tree[0].children[0].props.title, 'second');
  assert.equal(runtime.getRegionState(second, 'shared', 'selection', 'NO_LEAK'), 'SECOND');
  assert.ok(disposed.includes('first'));
  assert.ok(!disposed.includes('second'));
});

test('independent document limits and key scopes apply to each sibling region', () => {
  const runtime = new OpenUIRuntime({ limits: { maxNodes: 1 } });
  const one = Symbol('one'); const two = Symbol('two');
  runtime.validateRegion(one, tree());
  runtime.validateRegion(two, tree());
  runtime.applyRegion(one, tree());
  runtime.applyRegion(two, tree('two'));
  assert.equal(runtime.tree.length, 2);
  assert.throws(() => runtime.getState('card', 'x', 0), /ambiguous/);
  assert.throws(() => runtime.applyRegion(one, [...tree(), ...tree()]), /Maximum node count/);
});

test('base remove and patch remain authoritative across unrelated region updates', () => {
  const runtime = new OpenUIRuntime();
  const owner = Symbol('other');
  runtime.apply(tree('original'));
  runtime.patch('card', tree('patched')[0]);
  runtime.applyRegion(owner, [{ ...tree('other')[0], key: 'other' }]);
  assert.equal(runtime.tree[0].props.title, 'patched');
  runtime.remove('card');
  runtime.applyRegion(owner, [{ ...tree('changed')[0], key: 'other' }]);
  assert.deepEqual(runtime.tree.map(node => node.key), ['other']);
  runtime.clearRegion(owner);
  assert.deepEqual(runtime.tree, []);
});

test('owned region patch and remove survive recomposition of other owners', () => {
  const runtime = new OpenUIRuntime();
  const first = Symbol('first'); const second = Symbol('second');
  runtime.applyRegion(first, tree('original'));
  runtime.patch('card', tree('patched')[0]);
  runtime.applyRegion(second, [{ ...tree('second')[0], key: 'other' }]);
  assert.equal(runtime.getRegionState(first, 'card', 'x', 'ok'), 'ok');
  assert.equal(runtime.tree[0].props.title, 'patched');
  runtime.remove('card');
  runtime.clearRegion(second);
  assert.deepEqual(runtime.tree, []);
});

test('explicitly scoped patch/remove work even with identical keys in separate owners', () => {
  const runtime = new OpenUIRuntime();
  const first = Symbol('first'); const second = Symbol('second');
  runtime.applyRegion(first, tree('first'));
  runtime.applyRegion(second, tree('second'));
  assert.throws(() => runtime.patch('card', tree('wrong')[0]), /ambiguous/);
  runtime.patchRegion(second, 'card', tree('updated')[0]);
  assert.deepEqual(runtime.tree.map(node => node.props.title), ['first', 'updated']);
  runtime.removeRegion(first, 'card');
  assert.deepEqual(runtime.tree.map(node => node.props.title), ['updated']);
  runtime.applyRegion(second, tree('changed'));
  assert.deepEqual(runtime.tree.map(node => node.props.title), ['changed']);
});

test('array custom properties cannot bypass action payload byte limits', async () => {
  let called = 0;
  const runtime = new OpenUIRuntime({ actions: { send: () => { called++; } }, limits: { maxActionBytes: 4 } });
  const array = [];
  array.extra = 'hidden payload exceeding the limit';
  await assert.rejects(runtime.dispatch('send', array), /array.*properties/i);
  assert.equal(called, 0);
});

test('action normalization rejects sparse arrays and bounds depth independently', async () => {
  let called = 0;
  const runtime = new OpenUIRuntime({ actions: { send: () => { called++; } }, limits: { maxActionDepth: 1 } });
  await assert.rejects(runtime.dispatch('send', Array(3)), /dense/);
  await assert.rejects(runtime.dispatch('send', { child: { nested: true } }), /depth/);
  assert.equal(called, 0);
});

test('action byte budget is checked before walking the remainder of the input', async () => {
  const runtime = new OpenUIRuntime({ actions: { send: () => assert.fail('must not dispatch') }, limits: { maxActionBytes: 12 } });
  const input = Object.defineProperty({ first: 'x'.repeat(80) }, 'late', { enumerable: true, get() { assert.fail('must not invoke getter'); } });
  await assert.rejects(runtime.dispatch('send', input), /size limit/);
});

test('exact JSON UTF-8 budget includes escaped strings, multibyte characters, keys and repeated aliases', async () => {
  const shared = { message: 'a"\\\n🙂' };
  const input = { one: shared, two: shared, list: [true, null, -3] };
  const bytes = new TextEncoder().encode(JSON.stringify(input)).length;
  const accepted = new OpenUIRuntime({ actions: { send: value => JSON.stringify(value) }, limits: { maxActionBytes: bytes } });
  assert.equal(await accepted.dispatch('send', input), JSON.stringify(input));
  const rejected = new OpenUIRuntime({ actions: { send: () => assert.fail('over budget') }, limits: { maxActionBytes: bytes - 1 } });
  await assert.rejects(rejected.dispatch('send', input), /size limit/);
});

test('invalid runtime resource settings fail closed, zero remains a restrictive value', async () => {
  for (const name of ['maxNodes', 'maxDepth', 'maxActionBytes', 'maxActionDepth']) {
    for (const value of [NaN, Infinity, -1, 1.5, '8']) {
      assert.throws(() => new OpenUIRuntime({ limits: { [name]: value } }), RangeError);
    }
  }
  const runtime = new OpenUIRuntime({ actions: { send: () => assert.fail('zero denies payload') }, limits: { maxNodes: 0, maxActionBytes: 0 } });
  assert.throws(() => runtime.apply(tree()), /Maximum node count/);
  await assert.rejects(runtime.dispatch('send', null), /size limit/);
});

test('large sparse lengths and custom serialization hooks reject before dispatch', async () => {
  let invoked = false;
  const runtime = new OpenUIRuntime({ actions: { send: () => assert.fail('must not dispatch') }, limits: { maxActionBytes: 32 } });
  await assert.rejects(runtime.dispatch('send', Array(1000)), /size limit/);
  await assert.rejects(runtime.dispatch('send', { toJSON() { invoked = true; return null; } }), /JSON values/);
  assert.equal(invoked, false);
});

test('well-formed JSON escaping and zero-depth limits have exact boundaries', async () => {
  const value = '\ud800\u0001';
  const bytes = new TextEncoder().encode(JSON.stringify(value)).length;
  const accepted = new OpenUIRuntime({ actions: { send: input => input }, limits: { maxActionDepth: 0, maxActionBytes: bytes } });
  assert.equal(await accepted.dispatch('send', value), value);
  const denied = new OpenUIRuntime({ actions: { send: () => assert.fail('too large') }, limits: { maxActionBytes: bytes - 1 } });
  await assert.rejects(denied.dispatch('send', value), /size limit/);
  await assert.rejects(accepted.dispatch('send', [1]), /depth limit/);
});
