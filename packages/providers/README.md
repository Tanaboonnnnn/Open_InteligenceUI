# Provider adapters

The provider contract is `stream({ messages, signal, temperature, maxTokens }): AsyncIterable<string>`. Included implementations:

- `MockProvider`: deterministic local fixtures; no network or API key.
- `createOpenAICompatibleProvider`: chat-completions SSE endpoint.
- `createAnthropicProvider`: Messages SSE endpoint with `x-api-key` and `anthropic-version` headers.
- `createGeminiProvider`: Gemini `streamGenerateContent?alt=sse` endpoint.
- `createOllamaProvider`: local Ollama `/api/chat` NDJSON endpoint (loopback HTTP only; remote hosts require HTTPS).

Provider adapters accept an injected `fetchImpl` for deterministic contract tests. Remote endpoints must use HTTPS; localhost is permitted for local OpenAI-compatible model servers. Keep provider API keys on a trusted server, not in browser bundles. These adapters cover text streaming only; tool calls, multimodal payloads, retries, usage accounting, and provider-specific safety metadata are not implemented yet.
