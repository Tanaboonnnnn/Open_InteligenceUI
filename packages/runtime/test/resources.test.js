import test from 'node:test';
import assert from 'node:assert/strict';
import * as runtime from '../src/index.js';

const reference = id => ({ kind: 'resource', id });
const tick = () => new Promise(resolve => setImmediate(resolve));

test('only explicitly registered opaque resources are resolved, with bounded JSON results', async () => {
  let called = 0;
  const resolver = new runtime.ResourceResolver({ handlers: { avatar: ({ signal }) => { called++; assert.equal(signal.aborted, false); return { name: 'Ada' }; } } });
  const result = await resolver.resolve(reference('avatar'));
  assert.equal(result.name, 'Ada');
  assert.equal(Object.getPrototypeOf(result), null);
  await assert.rejects(resolver.resolve(reference('missing')), { code: 'RESOURCE_NOT_GRANTED' });
  assert.equal(called, 1);
});

test('invalid references and non-opaque ids reject without invoking getters', async () => {
  let invoked = false;
  const resolver = new runtime.ResourceResolver({ handlers: { avatar: () => { invoked = true; } } });
  const getter = Object.defineProperty({ kind: 'resource' }, 'id', { get() { invoked = true; return 'avatar'; } });
  for (const input of [null, 'avatar', getter, { ...reference('avatar'), owner: 'other' }, reference('https://example.test/a'), Object.create(reference('avatar'))]) {
    await assert.rejects(resolver.resolve(input), { code: 'INVALID_REFERENCE' });
  }
  assert.equal(invoked, false);
  assert.throws(() => new runtime.ResourceResolver({ handlers: { 'https://example.test': () => null } }), TypeError);
});

test('abort stops waiting promptly but retains a slot until an uncooperative handler settles', async () => {
  let release, started, observedSignal, calls = 0;
  const entered = new Promise(resolve => { started = resolve; });
  const resolver = new runtime.ResourceResolver({ maxConcurrent: 1, handlers: {
    slow: ({ signal }) => { calls++; observedSignal = signal; started(); return new Promise(resolve => { release = resolve; }); },
    fast: () => { calls++; return 'ready'; },
  } });
  const controller = new AbortController();
  const active = resolver.resolve(reference('slow'), { signal: controller.signal });
  await entered;
  controller.abort();
  await assert.rejects(active, { name: 'AbortError' });
  assert.equal(observedSignal.aborted, true);
  await assert.rejects(resolver.resolve(reference('fast')), { code: 'RESOURCE_BUSY' });
  assert.equal(calls, 1);
  release('late');
  await tick();
  assert.equal(await resolver.resolve(reference('fast')), 'ready');
  assert.equal(calls, 2);
});

test('timeout aborts the handler, retains its concurrency slot and never retries', async () => {
  let release, calls = 0, signal;
  const resolver = new runtime.ResourceResolver({ maxConcurrent: 1, timeoutMs: 15, handlers: {
    slow: info => { calls++; signal = info.signal; return new Promise(resolve => { release = resolve; }); },
    fast: () => 'ok',
  } });
  await assert.rejects(resolver.resolve(reference('slow')), { code: 'RESOURCE_TIMEOUT' });
  assert.ok(signal.aborted);
  await assert.rejects(resolver.resolve(reference('fast')), { code: 'RESOURCE_BUSY' });
  release('late');
  await tick();
  assert.equal(await resolver.resolve(reference('fast')), 'ok');
  assert.equal(calls, 1);
});

test('pre-abort, oversized or non-JSON results fail closed; errors do not leak host messages', async () => {
  let invoked = 0;
  const resolver = new runtime.ResourceResolver({ maxBytes: 4, handlers: {
    valid: () => { invoked++; return 'é'; },
    big: () => ['too big'],
    hidden: () => Object.assign([], { extra: 'hidden' }),
    error: () => { throw Error('secret host value'); },
  } });
  const controller = new AbortController(); controller.abort();
  await assert.rejects(resolver.resolve(reference('valid'), { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(invoked, 0);
  assert.equal(await resolver.resolve(reference('valid')), 'é');
  await assert.rejects(resolver.resolve(reference('big')), { code: 'INVALID_RESULT' });
  await assert.rejects(resolver.resolve(reference('hidden')), { code: 'INVALID_RESULT' });
  await assert.rejects(resolver.resolve(reference('error')), error => error.code === 'RESOURCE_FAILED' && !error.message.includes('secret'));
});
