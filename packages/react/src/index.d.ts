export interface ReactRendererOptions {
  React: { createElement(type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown };
  components: Record<string, unknown | { component: unknown }>;
  runtime?: { dispatch(action: string, input: unknown): Promise<unknown> };
  data?: Record<string, unknown>;
}
import type { RendererAdapter } from '@open-inteligenceui/runtime/renderer';
export declare function createReactRenderer(options: ReactRendererOptions): RendererAdapter<unknown, unknown[]>;
export interface OpenUIReactBindings {
  OpenUIProvider: (props: { runtime: { apply(instructions: unknown[]): unknown[]; dispatch(action: string, input: unknown): Promise<unknown> }; components: Record<string, unknown>; data?: Record<string, unknown>; children?: unknown }) => unknown;
  OpenUI: (props: { source: string; componentSchemas?: Map<string, unknown> | Record<string, unknown>; actions?: string[]; fallback?: unknown }) => unknown;
  OpenUIStream: (props: { source?: AsyncIterable<string> | ((context: { signal: AbortSignal }) => AsyncIterable<string>); provider?: { stream(options: { messages: unknown[]; signal?: AbortSignal }): AsyncIterable<string> }; messages?: unknown[]; componentSchemas?: Map<string, unknown> | Record<string, unknown>; actions?: string[]; signal?: AbortSignal; onUpdate?: (update: unknown) => void | Promise<void>; onError?: (error: Error) => void; fallback?: unknown }) => unknown;
  useOpenUIRuntime: () => unknown;
}
export declare function createOpenUIReactBindings(React: Record<string, any>): OpenUIReactBindings;
