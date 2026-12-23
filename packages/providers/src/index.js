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
  const maxBufferedBytes = 128 * 1024;
  const byteLength = value => new TextEncoder().encode(value).length;
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
      let boundary;
      while ((boundary = /\r\n\r\n|\r\n\n|\n\r\n|\n\n|\r\r/.exec(buffer)) !== null) {
        const event = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        if (byteLength(event) > maxBufferedBytes) throw new ProviderError('Provider SSE event exceeds buffer limit', { provider });
        const data = event.split(/\r\n|\n|\r/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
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
      if (byteLength(buffer) > maxBufferedBytes) throw new ProviderError('Provider SSE pending buffer exceeds limit', { provider });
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
  return createSSEProvider({ ...options, endpoint, apiKey, provider: 'anthropic', authHeader: false, headers: { 'x-api-key': apiKey ?? '', 'anthropic-version': '2023-06-01', ...(options.headers ?? {}) }, buildBody: ({ model, messages, temperature, maxTokens }) => ({ model, system: messages.filter(message => message.role === 'system').map(message => String(message.content ?? '')).join('\n\n') || undefined, messages: messages.filter(message => message.role !== 'system'), stream: true, max_tokens: maxTokens ?? 1024, ...(temperature === undefined ? {} : { temperature }) }) });
}

export function createGeminiProvider({ endpoint, apiKey, model, fetchImpl = fetch }) {
  validateModel(model);
  const url = endpoint ? new URL(endpoint) : new URL(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') throw new TypeError('Provider endpoint must use HTTPS');
  return {
    async *stream({ messages, signal, temperature, maxTokens } = {}) {
      if (!Array.isArray(messages)) throw new TypeError('messages must be an array');
      const target = new URL(url);
      const contents = messages.filter(message => message.role !== 'system').map(message => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(message.content ?? '') }] }));
      const systemText = messages.filter(message => message.role === 'system').map(message => String(message.content ?? '')).join('\n\n');
      const response = await fetchImpl(target, { method: 'POST', signal, headers: { 'content-type': 'application/json', accept: 'text/event-stream', ...(apiKey ? { 'x-goog-api-key': apiKey } : {}) }, body: JSON.stringify({ contents, ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}), generationConfig: { ...(temperature === undefined ? {} : { temperature }), ...(maxTokens === undefined ? {} : { maxOutputTokens: maxTokens }) } }) });
      if (!response.ok) throw new ProviderError(`Gemini request failed (${response.status})`, { provider: 'gemini', status: response.status });
      yield* readSSE(response, 'gemini');
    },
  };
}

/** Ollama /api/chat streaming NDJSON adapter for local models. */
export function createOllamaProvider({ endpoint = 'http://127.0.0.1:11434/api/chat', model, fetchImpl = fetch }) {
  validateModel(model);
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]', '::1'].includes(url.hostname)) throw new TypeError('Ollama HTTP endpoints must be loopback; remote endpoints require HTTPS');
  return {
    async *stream({ messages, signal, temperature, maxTokens } = {}) {
      if (!Array.isArray(messages)) throw new TypeError('messages must be an array');
      const response = await fetchImpl(url, { method: 'POST', signal, headers: { 'content-type': 'application/json', accept: 'application/x-ndjson' }, body: JSON.stringify({ model, messages, stream: true, options: { ...(temperature === undefined ? {} : { temperature }), ...(maxTokens === undefined ? {} : { num_predict: maxTokens }) } }) });
      if (!response.ok) throw new ProviderError(`Ollama request failed (${response.status})`, { provider: 'ollama', status: response.status });
      if (!response.body?.getReader) throw new ProviderError('Ollama response body is unavailable', { provider: 'ollama' });
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = '';
      const maxLineBytes = 128 * 1024;
      const byteLength = value => new TextEncoder().encode(value).length;
      try {
        while (true) {
          const { value, done } = await reader.read();
          buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
          let newline;
          while ((newline = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, newline).trim(); buffer = buffer.slice(newline + 1);
            if (!line) continue;
            if (byteLength(line) > maxLineBytes) throw new ProviderError('Ollama NDJSON line exceeds buffer limit', { provider: 'ollama' });
            let payload;
            try { payload = JSON.parse(line); } catch (cause) { throw new ProviderError('Ollama returned malformed NDJSON', { provider: 'ollama', cause }); }
            if (payload.error) throw new ProviderError(payload.error, { provider: 'ollama' });
            if (payload.message?.content) yield payload.message.content;
          }
          if (byteLength(buffer) > maxLineBytes) throw new ProviderError('Ollama NDJSON pending buffer exceeds limit', { provider: 'ollama' });
          if (done) break;
        }
        if (buffer.trim()) {
          if (byteLength(buffer) > maxLineBytes) throw new ProviderError('Ollama NDJSON line exceeds buffer limit', { provider: 'ollama' });
          let payload;
          try { payload = JSON.parse(buffer); } catch (cause) { throw new ProviderError('Ollama ended with malformed NDJSON', { provider: 'ollama', cause }); }
          if (payload.error) throw new ProviderError(payload.error, { provider: 'ollama' });
          if (payload.message?.content) yield payload.message.content;
        }
      } finally { reader.releaseLock(); }
    },
  };
}
