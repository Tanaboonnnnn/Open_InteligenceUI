import type { ReactNode, ReactElement } from 'react';
import type { ComponentDefinition, CompileLimits } from '@open-inteligenceui/compiler';
import type { OpenUIRuntime, ResourceResolver, ResourceReference } from '@open-inteligenceui/runtime';
import type { RegionStreamEvent, RegionStreamUpdate, PreviewNode, ProgressivePreview } from '@open-inteligenceui/core';

export { createReactRenderer, createOpenUIReactBindings } from './index.js';

export declare function OpenUIProvider(props: {
  runtime: OpenUIRuntime;
  components: Record<string, unknown>;
  data?: Record<string, unknown>;
  renderLimits?: { maxRenderBytes?: number; maxRenderDepth?: number };
  children?: ReactNode;
}): ReactElement;

export declare function OpenUI(props: {
  source: string;
  componentSchemas: Map<string, ComponentDefinition> | Record<string, ComponentDefinition>;
  actions?: string[];
  resources?: string[];
  fallback?: ReactNode;
  resetKey?: unknown;
  onError?: (error: Error) => void;
}): ReactElement | null;

export declare function OpenUIStream(props: {
  source?: AsyncIterable<string> | ((context: { signal: AbortSignal }) => AsyncIterable<string>);
  provider?: { stream(options: { messages: { role: string; content: string }[]; signal?: AbortSignal }): AsyncIterable<string> };
  messages?: { role: string; content: string }[];
  componentSchemas: Map<string, ComponentDefinition> | Record<string, ComponentDefinition>;
  actions?: string[];
  resources?: string[];
  maxChunks?: number;
  maxBufferBytes?: number;
  maxChunkBytes?: number;
  maxDocumentBytes?: number;
  signal?: AbortSignal;
  fallback?: ReactNode;
  resetKey?: unknown;
  onUpdate?: (update: unknown) => void | Promise<void>;
  onError?: (error: Error) => void;
}): ReactElement | null;

export interface OpenUIRegionStreamProps {
  source: AsyncIterable<RegionStreamEvent> | ((context: { signal: AbortSignal }) => AsyncIterable<RegionStreamEvent>);
  componentSchemas: Map<string, ComponentDefinition> | Record<string, ComponentDefinition>;
  actions?: string[];
  resources?: string[];
  limits?: CompileLimits;
  maxFrames?: number;
  maxPayloadBytes?: number;
  maxTotalPayloadBytes?: number;
  signal?: AbortSignal;
  fallback?: ReactNode;
  resetKey?: unknown;
  /** tree is scoped to this subscription, not the aggregate runtime. */
  onUpdate?: (update: RegionStreamUpdate) => void;
  onError?: (error: Error) => void;
}
export declare function OpenUIRegionStream(props: OpenUIRegionStreamProps): ReactElement | null;

export type OpenUIProgressiveStreamProps = (
  | { source: AsyncIterable<string> | ((context: { signal: AbortSignal }) => AsyncIterable<string>); provider?: never }
  | { source?: never; provider: { stream(options: { messages: { role: string; content: string }[]; signal?: AbortSignal }): AsyncIterable<string> } }
) & {
  messages?: { role: string; content: string }[];
  componentSchemas: Map<string, ComponentDefinition> | Record<string, ComponentDefinition>;
  actions?: string[];
  resources?: string[];
  limits?: CompileLimits;
  maxChunks?: number;
  maxDocumentBytes?: number;
  maxNodes?: number;
  maxDepth?: number;
  maxBufferBytes?: number;
  maxChunkBytes?: number;
  signal?: AbortSignal;
  /** Trusted host override. Default preview renders inert escaped text only. */
  renderPreview?: (preview: readonly PreviewNode[]) => ReactNode;
  onPreview?: (update: ProgressivePreview) => void;
  onError?: (error: Error) => void;
  fallback?: ReactNode;
  resetKey?: unknown;
};
export declare function OpenUIProgressiveStream(props: OpenUIProgressiveStreamProps): ReactNode;

export declare function useOpenUIRuntime(): OpenUIRuntime;

export type OpenUIResourceState =
  | { readonly status: 'idle' | 'pending' }
  | { readonly status: 'ready'; readonly value: unknown }
  | { readonly status: 'error'; readonly error: unknown };
/** Effect-scoped host resource request; no implicit retry/cache or SSR fetch. */
export declare function useOpenUIResource(resolver: Pick<ResourceResolver, 'resolve'>, reference: ResourceReference | null | undefined): OpenUIResourceState;
