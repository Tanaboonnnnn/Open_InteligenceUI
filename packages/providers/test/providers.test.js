import test from 'node:test';
import assert from 'node:assert/strict';
import { MockProvider, createOpenAICompatibleProvider, createAnthropicProvider, createGeminiProvider, createOllamaProvider, ProviderError } from '../src/index.js';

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

test('Anthropic system messages are moved to the top-level system field', async () => {
  let request;
  const provider = createAnthropicProvider({ apiKey: 'test', model: 'test', fetchImpl: async (_url, init) => { request = init; return sseResponse([]); } });
  for await (const _chunk of provider.stream({ messages: [{ role: 'system', content: 'Be concise' }, { role: 'user', content: 'Hi' }] })) {}
  const body = JSON.parse(request.body);
  assert.equal(body.system, 'Be concise');
  assert.equal(body.messages.length, 1);
});

test('Gemini adapter extracts candidate text', async () => {
  const provider = createGeminiProvider({ apiKey: 'test', model: 'test', fetchImpl: async () => sseResponse([{ candidates: [{ content: { parts: [{ text: 'hello' }] } }] }]) });
  const chunks = []; for await (const chunk of provider.stream({ messages: [{ role: 'user', content: 'hi' }] })) chunks.push(chunk);
  assert.deepEqual(chunks, ['hello']);
});

test('Gemini system messages use systemInstruction, not user content', async () => {
  let requestUrl; let request;
  const provider = createGeminiProvider({ apiKey: 'test', model: 'test', fetchImpl: async (url, init) => { requestUrl = url; request = init; return sseResponse([]); } });
  for await (const _chunk of provider.stream({ messages: [{ role: 'system', content: 'Be concise' }, { role: 'user', content: 'Hi' }] })) {}
  const body = JSON.parse(request.body);
  assert.equal(body.systemInstruction.parts[0].text, 'Be concise');
  assert.equal(body.contents.length, 1);
  assert.equal(requestUrl.searchParams.has('key'), false, 'API keys must not appear in URLs or proxy logs');
  assert.equal(request.headers['x-goog-api-key'], 'test');
});

test('rejects insecure remote endpoints', () => {
  assert.throws(() => createOpenAICompatibleProvider({ endpoint: 'http://example.test', model: 'test' }), /HTTPS/);
});

test('SSE accepts CRLF line endings split across network chunks', async () => {
  const encoder = new TextEncoder();
  const parts = [
    'data: {"choices":[{"delta":{"content":"hello"}}]}\r',
    '\n\r',
    '\ndata: [DONE]\r\n\r\n',
  ];
  const response = new Response(new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  }), { status: 200 });
  const provider = createOpenAICompatibleProvider({ endpoint: 'https://example.test/v1/chat/completions', model: 'test', fetchImpl: async () => response });
  const output = [];
  for await (const chunk of provider.stream({ messages: [] })) output.push(chunk);
  assert.deepEqual(output, ['hello']);
});

test('SSE rejects unbounded buffered events before allocating megabytes', async () => {
  const encoder = new TextEncoder();
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('data: ' + 'x'.repeat(1024 * 1024 + 1)));
      controller.close();
    },
  }), { status: 200 });
  const provider = createOpenAICompatibleProvider({ endpoint: 'https://example.test/v1/chat/completions', model: 'test', fetchImpl: async () => response });
  await assert.rejects(async () => {
    for await (const _chunk of provider.stream({ messages: [] })) {}
  }, /limit|large/i);
});

test('Ollama adapter extracts streamed NDJSON text from loopback server', async () => {
  const encoder = new TextEncoder();
  const response = new Response(new ReadableStream({ start(controller) { controller.enqueue(encoder.encode('{"message":{"content":"hello"},"done":false}\n')); controller.enqueue(encoder.encode('{"message":{"content":" world"},"done":true}\n')); controller.close(); } }), { status: 200 });
  const provider = createOllamaProvider({ model: 'local-test', fetchImpl: async () => response });
  const chunks = []; for await (const chunk of provider.stream({ messages: [{ role: 'user', content: 'hi' }] })) chunks.push(chunk);
  assert.deepEqual(chunks, ['hello', ' world']);
  assert.throws(() => createOllamaProvider({ endpoint: 'http://example.test/api/chat', model: 'x' }), /loopback/);
});

test('Ollama refuses oversized unterminated NDJSON lines', async () => {
  const encoder = new TextEncoder();
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('x'.repeat(1024 * 1024 + 1)));
      controller.close();
    },
  }), { status: 200 });
  const provider = createOllamaProvider({ model: 'local-test', fetchImpl: async () => response });
  await assert.rejects(async () => {
    for await (const _chunk of provider.stream({ messages: [] })) {}
  }, /limit|large/i);
});
