import type { CompileLimits } from '@open-inteligenceui/compiler';
import type { ASTNode, SourceSpan, LiteralNode, ExpressionNode } from '@open-inteligenceui/parser';
export declare class StreamParseError extends Error { offset: number }
export declare class IncrementalParser {
  constructor(options?: { maxBufferBytes?: number; maxChunkBytes?: number; maxDocumentBytes?: number });
  push(chunk: string): { nodes: ASTNode[]; pending: boolean; bufferedBytes: number };
  finish(): { nodes: ASTNode[]; pending: false };
}
export type LexicalToken = {
  readonly raw: string;
  readonly span: Readonly<SourceSpan>;
} & (
  | { readonly type: 'text' | 'expression'; readonly name?: never }
  | { readonly type: 'openTag' | 'closeTag' | 'selfClosingTag'; readonly name: string }
);
/** Lexical tokens inside a retained frame are provisional, not a validated AST. */
export declare class IncrementalTokenizer {
  constructor(options?: { maxBufferBytes?: number; maxChunkBytes?: number; maxDocumentBytes?: number });
  push(chunk: string): { tokens: LexicalToken[]; pending: boolean; bufferedBytes: number };
  finish(): { tokens: LexicalToken[]; pending: false };
}
export type PreviewNode =
  | { readonly kind: 'text'; readonly value: string; readonly span: Readonly<SourceSpan> }
  | { readonly kind: 'expression'; readonly source: string; readonly span: Readonly<SourceSpan> }
  | { readonly kind: 'component'; readonly name: string; readonly props: Readonly<Record<string, LiteralNode | ExpressionNode>>;
      readonly selfClosing: boolean; readonly openingSpan: Readonly<SourceSpan>; readonly closingSpan?: Readonly<SourceSpan>;
      readonly complete: boolean; readonly children: readonly PreviewNode[]; readonly span: Readonly<SourceSpan> };
export interface ProgressivePreview {
  readonly preview: readonly PreviewNode[];
  readonly pending: boolean;
  readonly bufferedBytes: number;
}
export declare class IncrementalTreeParser {
  constructor(options?: { maxDocumentBytes?: number; maxNodes?: number; maxDepth?: number; maxBufferBytes?: number; maxChunkBytes?: number });
  readonly preview: readonly PreviewNode[];
  push(chunk: string): ProgressivePreview;
  finish(): { readonly status: 'complete'; readonly nodes: readonly ASTNode[] };
}
export declare function consumeStream(source: AsyncIterable<string>, options?: { signal?: AbortSignal; onChunk?: (chunk: string, index: number) => void | Promise<void>; maxChunks?: number }): Promise<{ chunks: number }>;
type UIStreamInput =
  | { source: AsyncIterable<string> | ((context: { signal?: AbortSignal }) => AsyncIterable<string>); provider?: never }
  | { source?: never; provider: { stream(options: { messages: unknown[]; signal?: AbortSignal }): AsyncIterable<string> } };
export declare function runUIStream(options: UIStreamInput & {
  messages?: unknown[];
  components: Map<string, unknown> | Record<string, unknown>;
  actions?: string[];
  resources?: string[];
  runtime: { apply(instructions: unknown[]): unknown[]; tree: unknown[] };
  signal?: AbortSignal;
  /** The runtime awaits asynchronous callbacks before requesting the next chunk. */
  onUpdate?: (update: { instructions: unknown[]; tree: unknown[]; update: number }) => void;
  maxChunks?: number;
  maxBufferBytes?: number;
  /** Total accepted UTF-8 source bytes; default 1 MiB. */
  maxDocumentBytes?: number;
  /** Independent UTF-8 cap for one input chunk. */
  maxChunkBytes?: number;
}): Promise<{ instructions: unknown[]; tree: unknown[]; updates: number; chunks: number }>;

export declare function runProgressiveUIStream(options: UIStreamInput & {
  messages?: unknown[];
  components: Map<string, unknown> | Record<string, unknown>;
  actions?: string[];
  resources?: string[];
  runtime: { apply(instructions: unknown[]): unknown[]; tree: unknown[] };
  signal?: AbortSignal;
  onPreview?: (update: ProgressivePreview) => void;
  limits?: CompileLimits;
  maxChunks?: number;
  maxDocumentBytes?: number;
  maxNodes?: number;
  maxDepth?: number;
  maxBufferBytes?: number;
  maxChunkBytes?: number;
}): Promise<{ instructions: unknown[]; tree: unknown[]; previews: number; chunks: number }>;
