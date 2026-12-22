import test from 'node:test';
import assert from 'node:assert/strict';
import { MockProvider, createOpenAICompatibleProvider, createAnthropicProvider, createGeminiProvider, ProviderError } from '../src/index.js';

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

function sseResponse(events) {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({ start(controller) { for (const event of events) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); controller.enqueue(encoder.encode('data: [DONE]\n\n')); controller.close(); } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

test('OpenAI-compatible adapter extracts text deltas', async () => {
  const provider = createOpenAICompatibleProvider({ endpoint: 'https://example.test/v1/chat/completions', model: 'test', fetchImpl: async () => sseResponse([{ choices: [{ delta: { content: 'hello' } }] }]) });
  const chunks = []; for await (const chunk of provider.stream({ messages: [{ role: 'user', content: 'hi' }] })) chunks.push(chunk);
  assert.deepEqual(chunks, ['hello']);
});

test('Anthropic adapter extracts text_delta events', async () => {
  let request;
  const provider = createAnthropicProvider({ apiKey: 'test', model: 'test', fetchImpl: async (url, init) => { request = init; return sseResponse([{ type: 'content_block_delta', delta: { type: 'text_delta', text: 'hello' } }]); } });
  const chunks = []; for await (const chunk of provider.stream({ messages: [{ role: 'user', content: 'hi' }] })) chunks.push(chunk);
  assert.deepEqual(chunks, ['hello']);
  assert.equal(request.headers['x-api-key'], 'test');
  assert.equal(request.headers.authorization, undefined);
  assert.equal(JSON.parse(request.body).max_tokens, 1024);
});

test('Gemini adapter extracts candidate text', async () => {
  const provider = createGeminiProvider({ apiKey: 'test', model: 'test', fetchImpl: async () => sseResponse([{ candidates: [{ content: { parts: [{ text: 'hello' }] } }] }]) });
  const chunks = []; for await (const chunk of provider.stream({ messages: [{ role: 'user', content: 'hi' }] })) chunks.push(chunk);
  assert.deepEqual(chunks, ['hello']);
});

test('rejects insecure remote endpoints', () => {
  assert.throws(() => createOpenAICompatibleProvider({ endpoint: 'http://example.test', model: 'test' }), /HTTPS/);
});
