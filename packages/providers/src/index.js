export class ProviderError extends Error {
  constructor(message, { status, provider, cause } = {}) { super(message, { cause }); this.name = 'ProviderError'; this.status = status; this.provider = provider; }
}

function validateModel(model) {
  if (typeof model !== 'string' || !model.trim()) throw new TypeError('model is required');
}

/** Deterministic no-network provider for tests, demos, and recorded fixtures. */
export class MockProvider {
  constructor({ chunks = [], delayMs = 0, errorAt = -1 } = {}) { this.chunks = [...chunks]; this.delayMs = delayMs; this.errorAt = errorAt; }
  async *stream() {
    for (let i = 0; i < this.chunks.length; i++) {
      if (i === this.errorAt) throw new ProviderError('Mock provider injected failure', { provider: 'mock' });
      if (this.delayMs > 0) await new Promise(resolve => setTimeout(resolve, this.delayMs));
      yield String(this.chunks[i]);
    }
  }
}

async function* readSSE(response, provider) {
  if (!response.body?.getReader) throw new ProviderError('Streaming response body is unavailable', { provider });
  const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        const event = buffer.slice(0, boundary).replace(/\r/g, ''); buffer = buffer.slice(boundary + 2);
        for (const line of event.split('\n')) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') return;
          if (!data) continue;
          let payload;
          try { payload = JSON.parse(data); }
          catch (cause) { throw new ProviderError('Provider returned malformed SSE JSON', { provider, cause }); }
          const text = provider === 'anthropic'
            ? payload.type === 'content_block_delta' && payload.delta?.type === 'text_delta' ? payload.delta.text : ''
            : provider === 'gemini'
              ? payload.candidates?.[0]?.content?.parts?.map(part => part.text ?? '').join('') ?? ''
              : payload.choices?.[0]?.delta?.content ?? '';
          if (text) yield text;
          if (payload.error) throw new ProviderError(payload.error.message ?? 'Provider stream error', { provider });
        }
      }
      if (done) break;
    }
    if (buffer.trim()) throw new ProviderError('Provider stream ended with an incomplete SSE event', { provider });
  } finally { reader.releaseLock(); }
}

function createSSEProvider({ provider, endpoint, apiKey, model, fetchImpl = fetch, headers = {}, authHeader = true, buildBody }) {
  validateModel(model);
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') throw new TypeError('Provider endpoint must use HTTPS (localhost is allowed for local models)');
  return {
    async *stream({ messages, signal, temperature, maxTokens } = {}) {
      if (!Array.isArray(messages)) throw new TypeError('messages must be an array');
      const response = await fetchImpl(url, {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json', accept: 'text/event-stream', ...(authHeader && apiKey ? { authorization: `Bearer ${apiKey}` } : {}), ...headers },
        body: JSON.stringify(buildBody({ model, messages, temperature, maxTokens })),
      });
      if (!response.ok) {
        let detail = '';
        try { detail = (await response.text()).slice(0, 2048); } catch {}
        throw new ProviderError(`${provider} request failed (${response.status}): ${detail}`, { provider, status: response.status });
      }
      yield* readSSE(response, provider);
    },
  };
}

export function createOpenAICompatibleProvider(options) {
  return createSSEProvider({ ...options, provider: 'openai-compatible', buildBody: ({ model, messages, temperature, maxTokens }) => ({ model, messages, stream: true, ...(temperature === undefined ? {} : { temperature }), ...(maxTokens === undefined ? {} : { max_tokens: maxTokens }) }) });
}

export function createAnthropicProvider({ endpoint = 'https://api.anthropic.com/v1/messages', apiKey, ...options }) {
  return createSSEProvider({ ...options, endpoint, apiKey, provider: 'anthropic', authHeader: false, headers: { 'x-api-key': apiKey ?? '', 'anthropic-version': '2023-06-01', ...(options.headers ?? {}) }, buildBody: ({ model, messages, temperature, maxTokens }) => ({ model, messages, stream: true, max_tokens: maxTokens ?? 1024, ...(temperature === undefined ? {} : { temperature }) }) });
}

export function createGeminiProvider({ endpoint, apiKey, model, fetchImpl = fetch }) {
  validateModel(model);
  const url = endpoint ? new URL(endpoint) : new URL(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') throw new TypeError('Provider endpoint must use HTTPS');
  return {
    async *stream({ messages, signal, temperature, maxTokens } = {}) {
      if (!Array.isArray(messages)) throw new TypeError('messages must be an array');
      const target = new URL(url); if (apiKey) target.searchParams.set('key', apiKey);
      const contents = messages.map(message => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(message.content ?? '') }] }));
      const response = await fetchImpl(target, { method: 'POST', signal, headers: { 'content-type': 'application/json', accept: 'text/event-stream' }, body: JSON.stringify({ contents, generationConfig: { ...(temperature === undefined ? {} : { temperature }), ...(maxTokens === undefined ? {} : { maxOutputTokens: maxTokens }) } }) });
      if (!response.ok) throw new ProviderError(`Gemini request failed (${response.status})`, { provider: 'gemini', status: response.status });
      yield* readSSE(response, 'gemini');
    },
  };
}
