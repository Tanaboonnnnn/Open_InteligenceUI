import type { ASTNode } from '@open-inteligenceui/parser';
export declare class StreamParseError extends Error { offset: number }
export declare class IncrementalParser {
  constructor(options?: { maxBufferBytes?: number });
  push(chunk: string): { nodes: ASTNode[]; pending: boolean; bufferedBytes: number };
  finish(): { nodes: ASTNode[]; pending: false };
}
export declare function consumeStream(source: AsyncIterable<string>, options?: { signal?: AbortSignal; onChunk?: (chunk: string, index: number) => void | Promise<void>; maxChunks?: number }): Promise<{ chunks: number }>;
export declare function runUIStream(options: { source?: AsyncIterable<string> | ((context: { signal?: AbortSignal }) => AsyncIterable<string>); provider?: { stream(options: { messages: unknown[]; signal?: AbortSignal }): AsyncIterable<string> }; messages?: unknown[]; components: Map<string, unknown> | Record<string, unknown>; actions?: string[]; runtime: { apply(instructions: unknown[]): unknown[]; tree: unknown[] }; signal?: AbortSignal; onUpdate?: (update: { instructions: unknown[]; tree: unknown[]; update: number }) => void; maxChunks?: number; maxBufferBytes?: number }): Promise<{ instructions: unknown[]; tree: unknown[]; updates: number; chunks: number }>;
