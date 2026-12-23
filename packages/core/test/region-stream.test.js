import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/index.js';

const version = { major: 0, minor: 1 };
const replace = (seq, source) => ({ version, seq, op: 'replace', source });
const patch = (seq, key, source) => ({ version, seq, op: 'patch', key, source });
const remove = (seq, key) => ({ version, seq, op: 'remove', key });
const schemas = { Card: { props: ['key'] }, Text: { props: ['key', 'action'] } };
async function* stream(...frames) { yield* frames; }
const text = node => node.children[0].value;
const options = (runtime, owner, source, extras = {}) => ({ runtime, owner, source, components: schemas, ...extras });

test('region stream replaces, patches and removes only the host-owned region with keyed state intact', async () => {
  const runtime = new core.OpenUIRuntime();
  const owner = Symbol('mine'), other = Symbol('other');
  const compiled = core.compileDocument('<Text key="same">Other</Text>', { components: schemas });
  runtime.applyRegion(other, compiled.instructions);
  const updates = [];
  const result = await core.runRegionStream(options(runtime, owner, stream(
    replace(1, '<Card key="root"><Text key="same">Old</Text><Text key="remove">Delete</Text></Card>'),
    patch(2, 'same', '<Text key="same">New</Text>'),
    remove(3, 'remove'),
  ), { onUpdate: update => {
    updates.push([update.seq, update.op]);
    if (update.seq === 1) runtime.setRegionState(owner, 'same', 'input', 'typed');
    if (update.seq === 2) assert.equal(runtime.getRegionState(owner, 'same', 'input'), 'typed');
  } }));
  assert.deepEqual(updates, [[1, 'replace'], [2, 'patch'], [3, 'remove']]);
  assert.equal(result.frames, 3);
  assert.equal(runtime.tree.length, 2);
  assert.equal(text(runtime.tree[0]), 'Other');
  assert.equal(text(runtime.tree[1].children[0]), 'New');
  assert.equal(runtime.tree[1].children.length, 1);
});

test('strict monotonically increasing sequence and initial replace prevent patch replay', async () => {
  for (const bad of [patch(1, 'same', '<Text key="same">Replay</Text>'), patch(3, 'same', '<Text key="same">Skip</Text>'), remove(1, 'same')]) {
    const runtime = new core.OpenUIRuntime(), owner = Symbol();
    await assert.rejects(core.runRegionStream(options(runtime, owner, stream(replace(1, '<Text key="same">Good</Text>'), bad))), { code: 'INVALID_SEQUENCE' });
    assert.equal(text(runtime.tree[0]), 'Good');
  }
  const runtime = new core.OpenUIRuntime();
  await assert.rejects(core.runRegionStream(options(runtime, Symbol(), stream(remove(1, 'same')))), { code: 'INVALID_OPERATION' });
  assert.deepEqual(runtime.tree, []);
});

test('strict frame envelope rejects accessors, extra fields, unknown versions and invalid sequence without invoking getter', () => {
  let invoked = false;
  const getter = Object.defineProperty(replace(1, ''), 'source', { get() { invoked = true; return '<Text />'; } });
  const opGetter = Object.defineProperty(replace(1, ''), 'op', { get() { invoked = true; return 'replace'; } });
  for (const frame of [null, [], getter, opGetter, { ...replace(1, ''), owner: 'victim' },
    { ...replace(1, ''), [Symbol()]: 1 }, Object.create(replace(1, '')),
    replace(0, ''), replace(1.2, ''), { ...replace(1, ''), op: 'exec' }, remove(1, ''), patch(1, 'x', 4)]) {
    assert.throws(() => core.validateRegionEvent(frame), { name: 'ProtocolError', code: 'INVALID_ENVELOPE' });
  }
  assert.equal(invoked, false);
  assert.throws(() => core.validateRegionEvent({ ...replace(1, ''), version: { major: 0, minor: 2 } }), { code: 'UNSUPPORTED_PROTOCOL_VERSION' });
  const validated = core.validateRegionEvent(replace(1, '<Text />'));
  assert.deepEqual(validated, replace(1, '<Text />'));
  assert.ok(Object.isFrozen(validated));
});

test('a patch is exactly one compiled matching-key component and never bypasses the compiler', async () => {
  const bad = [
    patch(2, 'same', '<Text key="different" />'), patch(2, 'same', '<Text key="same"/><Text/>'),
    patch(2, 'same', '<Text key="same">'), patch(2, 'same', '<Text key="same" action="danger"/>'),
    patch(2, 'unknown', '<Text key="unknown"/>'), patch(2, 'same', '<Unknown key="same"/>'),
  ];
  for (const event of bad) {
    const runtime = new core.OpenUIRuntime();
    await assert.rejects(core.runRegionStream(options(runtime, Symbol(), stream(replace(1, '<Text key="same">Good</Text>'), event))));
    assert.equal(text(runtime.tree[0]), 'Good');
  }
});

test('frame size and count have independent bounds, invalid limits reject before iterator', async () => {
  const runtime = new core.OpenUIRuntime();
  await assert.rejects(core.runRegionStream(options(runtime, Symbol(), stream(replace(1, '<Text>🙂</Text>')), { maxPayloadBytes: 16 })), { code: 'PAYLOAD_LIMIT' });
  assert.deepEqual(runtime.tree, []);
  const owner = Symbol();
  await assert.rejects(core.runRegionStream(options(runtime, owner, stream(replace(1, '<Text key="x"/>'), remove(2, 'x')), { maxFrames: 1 })), /chunk count/);
  assert.equal(runtime.tree.length, 1);
  let entered = 0;
  const source = { [Symbol.asyncIterator]() { entered++; return stream()[Symbol.asyncIterator](); } };
  await assert.rejects(core.runRegionStream(options(runtime, Symbol(), source, { maxPayloadBytes: NaN })), RangeError);
  assert.equal(entered, 0);
});

test('same-owner streams cannot overlap, distinct owners can proceed, abort releases lease and ignores late frames', async () => {
  let release, returned = 0, blocked;
  const ready = new Promise(resolve => { blocked = resolve; });
  const runtime = new core.OpenUIRuntime(), owner = Symbol(), other = Symbol();
  const source = { [Symbol.asyncIterator]() {
    let first = true;
    return { next() { if (first) { first = false; return Promise.resolve({ done: false, value: replace(1, '<Text key="x">Old</Text>') }); }
      blocked(); return new Promise(resolve => { release = resolve; }); },
      return() { returned++; return Promise.resolve({ done: true }); } };
  } };
  const controller = new AbortController();
  const current = core.runRegionStream(options(runtime, owner, source, { signal: controller.signal }));
  await ready;
  await assert.rejects(core.runRegionStream(options(runtime, owner, stream(replace(1, '')))), { code: 'REGION_BUSY' });
  await core.runRegionStream(options(runtime, other, stream(replace(1, '<Text>Independent</Text>'))));
  controller.abort();
  await assert.rejects(current, { name: 'AbortError' });
  release({ done: false, value: patch(2, 'x', '<Text key="x">Late</Text>') });
  await core.runRegionStream(options(runtime, owner, stream(replace(1, '<Text key="x">Fresh</Text>'))));
  assert.equal(returned, 1);
  assert.deepEqual(runtime.tree.map(text), ['Fresh', 'Independent']);
});

test('callback rejection stops before the next pull, without replaying an applied event', async () => {
  const runtime = new core.OpenUIRuntime(), owner = {};
  let pulled = 0, cleanup = 0;
  const source = { async *[Symbol.asyncIterator]() { try { pulled++; yield replace(1, '<Text key="x">Once</Text>'); pulled++; yield remove(2, 'x'); } finally { cleanup++; } } };
  await assert.rejects(core.runRegionStream(options(runtime, owner, source, { onUpdate: () => { throw Error('host failed'); } })), /host failed/);
  assert.equal(pulled, 1);
  assert.equal(cleanup, 1);
  assert.equal(text(runtime.tree[0]), 'Once');
  await core.runRegionStream(options(runtime, owner, stream(replace(1, '<Text>Again</Text>'))));
  assert.equal(text(runtime.tree[0]), 'Again');
});

test('empty stream, pre-abort and bad host owner reject without mutation', async () => {
  const runtime = new core.OpenUIRuntime();
  await assert.rejects(core.runRegionStream(options(runtime, Symbol(), stream())), { code: 'INVALID_OPERATION' });
  await assert.rejects(core.runRegionStream(options(runtime, 'not-a-host-token', stream(replace(1, '')))), TypeError);
  let opened = 0;
  const controller = new AbortController();
  controller.abort();
  const source = { [Symbol.asyncIterator]() { opened++; return stream()[Symbol.asyncIterator](); } };
  await assert.rejects(core.runRegionStream(options(runtime, Symbol(), source, { signal: controller.signal })), { name: 'AbortError' });
  assert.equal(opened, 0);
  assert.deepEqual(runtime.tree, []);
});

test('ambiguous nested keys and duplicate sibling keys cannot change another node', async () => {
  const runtime = new core.OpenUIRuntime(), owner = Symbol();
  const source = '<Card key="a"><Text key="same">A</Text></Card><Card key="b"><Text key="same">B</Text></Card>';
  await assert.rejects(core.runRegionStream(options(runtime, owner, stream(replace(1, source), patch(2, 'same', '<Text key="same">Wrong</Text>')))), /ambiguous/);
  assert.deepEqual(runtime.tree.map(node => text(node.children[0])), ['A', 'B']);
  await assert.rejects(core.runRegionStream(options(runtime, owner, stream(replace(1, '<Text key="dup"/><Text key="dup"/>')))), /Duplicate sibling key/);
  assert.deepEqual(runtime.tree.map(node => text(node.children[0])), ['A', 'B']);
});

test('host callbacks enforce backpressure and cannot reenter the leased owner', async () => {
  const runtime = new core.OpenUIRuntime(), owner = {};
  let pulled = 0;
  async function* source() { pulled++; yield replace(1, '<Text key="x"/>'); pulled++; yield remove(2, 'x'); }
  await core.runRegionStream(options(runtime, owner, source(), { onUpdate: async update => {
    if (update.seq === 1) {
      await assert.rejects(core.runRegionStream(options(runtime, owner, stream(replace(1, '')))), { code: 'REGION_BUSY' });
      assert.equal(pulled, 1);
    }
  } }));
  assert.equal(pulled, 2);
  assert.deepEqual(runtime.tree, []);
});

test('event validation snapshots plain metadata and admits exact multibyte budgets', async () => {
  const runtime = new core.OpenUIRuntime(), owner = Symbol();
  const original = replace(1, '<Text>🙂</Text>');
  const validated = core.validateRegionEvent(original);
  original.source = 'Changed';
  assert.equal(validated.source, '<Text>🙂</Text>');
  await core.runRegionStream(options(runtime, owner, stream(validated), { maxPayloadBytes: 17 }));
  assert.equal(text(runtime.tree[0]), '🙂');
  const second = '<Text key="é"/>';
  const budget = new TextEncoder().encode(second).length + 2;
  await core.runRegionStream(options(runtime, owner, stream(replace(1, second), patch(2, 'é', second)), { maxPayloadBytes: budget }));
  await assert.rejects(core.runRegionStream(options(runtime, owner, stream(replace(1, second), patch(2, 'é', second)), { maxPayloadBytes: budget - 1 })), { code: 'PAYLOAD_LIMIT' });
});

test('removed keyed nodes cannot be resurrected by an out-of-order or absent-key patch', async () => {
  let disposed = 0;
  const runtime = new core.OpenUIRuntime({ onDispose: node => { if (node.key === 'x') disposed++; } });
  await assert.rejects(core.runRegionStream(options(runtime, Symbol(), stream(
    replace(1, '<Text key="x">First</Text>'), remove(2, 'x'), patch(3, 'x', '<Text key="x">Resurrect</Text>')
  ))), /not found/);
  assert.equal(disposed, 1);
  assert.deepEqual(runtime.tree, []);
});

test('raw source and region stream pass host resource grants without granting an unknown id', async () => {
  const components = { Avatar: { props: { image: { type: 'resource' }, key: { type: 'string' } } } };
  const runtime = new core.OpenUIRuntime();
  const src = '<Avatar key="a" image="avatar" />';
  async function* raw() { yield src; }
  await core.runUIStream({ source: raw(), runtime, components, resources: ['avatar'] });
  assert.deepEqual(runtime.tree[0].props.image, { kind: 'resource', id: 'avatar' });
  const owner = Symbol('resource');
  await core.runRegionStream({ source: stream(replace(1, src)), runtime, owner, components, resources: ['avatar'] });
  assert.deepEqual(runtime.getRegionTree(owner)[0].props.image, { kind: 'resource', id: 'avatar' });
  await assert.rejects(core.runRegionStream({ source: stream(replace(1, '<Avatar image="ungranted" />')), runtime, owner, components, resources: ['avatar'] }), /not granted/);
  assert.deepEqual(runtime.getRegionTree(owner)[0].props.image, { kind: 'resource', id: 'avatar' });
});

test('region stream enforces cumulative UTF-8 payload budget across commands', async () => {
  const runtime = new core.OpenUIRuntime(), owner = Symbol();
  const first = '<Text key="x">A</Text>', second = '<Text key="x">🙂</Text>';
  const cap = new TextEncoder().encode(first + 'x' + second).length - 1;
  await assert.rejects(core.runRegionStream(options(runtime, owner, stream(replace(1, first), patch(2, 'x', second)), { maxTotalPayloadBytes: cap })), { code: 'PAYLOAD_LIMIT' });
  assert.equal(text(runtime.tree[0]), 'A');
});
