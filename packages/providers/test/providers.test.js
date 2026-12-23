import test from 'node:test';
import assert from 'node:assert/strict';
import { MockProvider, ProviderError } from '../src/index.js';
import * as fixtures from '../src/index.js';

test('fixture package exposes no network adapters or credential API', () => {
  assert.deepEqual(Object.keys(fixtures).sort(), ['MockProvider', 'ProviderError']);
});

test('mock provider replays deterministic chunks', async () => {
  const chunks = [];
  for await (const chunk of new MockProvider({ chunks: ['<Card', ' />'] }).stream()) chunks.push(chunk);
  assert.deepEqual(chunks, ['<Card', ' />']);
});

test('mock provider can inject deterministic failures', async () => {
  const provider = new MockProvider({ chunks: ['a', 'b'], errorAt: 1 });
  const iterator = provider.stream();
  assert.equal((await iterator.next()).value, 'a');
  await assert.rejects(iterator.next(), ProviderError);
});
