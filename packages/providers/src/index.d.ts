export interface ProviderMessage { role: 'system' | 'user' | 'assistant'; content: string }
export interface StreamOptions { messages: ProviderMessage[]; signal?: AbortSignal; temperature?: number; maxTokens?: number }
export interface TextProvider { stream(options: StreamOptions): AsyncIterable<string> }
export declare class ProviderError extends Error { status?: number; provider?: string }
export declare class MockProvider implements TextProvider { constructor(options?: { chunks?: string[]; delayMs?: number; errorAt?: number }); stream(): AsyncIterable<string> }
export declare function createOpenAICompatibleProvider(options: { endpoint: string; apiKey?: string; model: string; fetchImpl?: typeof fetch }): TextProvider;
export declare function createAnthropicProvider(options: { endpoint?: string; apiKey: string; model: string; fetchImpl?: typeof fetch }): TextProvider;
export declare function createGeminiProvider(options: { endpoint?: string; apiKey?: string; model: string; fetchImpl?: typeof fetch }): TextProvider;
export declare function createOllamaProvider(options: { endpoint?: string; model: string; fetchImpl?: typeof fetch }): TextProvider;
