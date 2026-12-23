export interface ReactRendererOptions {
  React: { createElement(type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown };
  components: Record<string, unknown | { component: unknown }>;
  runtime?: { dispatch(action: string, input: unknown): Promise<unknown> };
  data?: Record<string, unknown>;
  maxRenderBytes?: number;
  maxRenderDepth?: number;
}
import type { OpenUIRegionStreamProps, OpenUIProgressiveStreamProps, OpenUIResourceState } from './entry.js';
import type { ResourceResolver, ResourceReference } from '@open-inteligenceui/runtime';
import type { RendererAdapter } from '@open-inteligenceui/runtime/renderer';
export declare function createReactRenderer(options: ReactRendererOptions): RendererAdapter<unknown, unknown[]>;
export interface OpenUIReactBindings {
  OpenUIProvider: (props: { runtime: { apply(instructions: unknown[]): unknown[]; dispatch(action: string, input: unknown): Promise<unknown> }; components: Record<string, unknown>; data?: Record<string, unknown>; renderLimits?: { maxRenderBytes?: number; maxRenderDepth?: number }; children?: unknown }) => unknown;
  OpenUI: (props: { source: string; componentSchemas?: Map<string, unknown> | Record<string, unknown>; actions?: string[]; resources?: string[]; fallback?: unknown; resetKey?: unknown; onError?: (error: Error) => void }) => unknown;
  OpenUIStream: (props: { source?: AsyncIterable<string> | ((context: { signal: AbortSignal }) => AsyncIterable<string>); provider?: { stream(options: { messages: unknown[]; signal?: AbortSignal }): AsyncIterable<string> }; messages?: unknown[]; maxChunks?: number; maxBufferBytes?: number; maxChunkBytes?: number; maxDocumentBytes?: number; componentSchemas?: Map<string, unknown> | Record<string, unknown>; actions?: string[]; resources?: string[]; signal?: AbortSignal; onUpdate?: (update: unknown) => void | Promise<void>; onError?: (error: Error) => void; fallback?: unknown; resetKey?: unknown }) => unknown;
  OpenUIRegionStream: (props: OpenUIRegionStreamProps) => unknown;
  OpenUIProgressiveStream: (props: OpenUIProgressiveStreamProps) => unknown;
  useOpenUIRuntime: () => unknown;
  useOpenUIResource: (resolver: Pick<ResourceResolver, 'resolve'>, reference: ResourceReference | null | undefined) => OpenUIResourceState;
}
export declare function createOpenUIReactBindings(React: Record<string, any>): OpenUIReactBindings;
