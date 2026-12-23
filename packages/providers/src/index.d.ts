export interface ProviderMessage { role: 'system' | 'user' | 'assistant'; content: string }
export interface StreamOptions { messages?: unknown[]; signal?: AbortSignal; temperature?: number; maxTokens?: number }
export interface TextProvider { stream(options?: StreamOptions): AsyncIterable<string> }
export declare class ProviderError extends Error { status?: number; provider?: string }
export declare class MockProvider implements TextProvider { constructor(options?: { chunks?: string[]; delayMs?: number; errorAt?: number }); stream(options?: StreamOptions): AsyncIterable<string> }
