import type { ReactNode, ReactElement } from 'react';
import type { ComponentDefinition } from '@open-inteligenceui/compiler';
import type { OpenUIRuntime } from '@open-inteligenceui/runtime';

export { createReactRenderer, createOpenUIReactBindings } from './index.js';

export declare function OpenUIProvider(props: {
  runtime: OpenUIRuntime;
  components: Record<string, unknown>;
  data?: Record<string, unknown>;
  children?: ReactNode;
}): ReactElement;

export declare function OpenUI(props: {
  source: string;
  componentSchemas: Map<string, ComponentDefinition> | Record<string, ComponentDefinition>;
  actions?: string[];
  fallback?: ReactNode;
}): ReactElement | null;

export declare function OpenUIStream(props: {
  source?: AsyncIterable<string> | ((context: { signal: AbortSignal }) => AsyncIterable<string>);
  provider?: { stream(options: { messages: { role: string; content: string }[]; signal?: AbortSignal }): AsyncIterable<string> };
  messages?: { role: string; content: string }[];
  componentSchemas: Map<string, ComponentDefinition> | Record<string, ComponentDefinition>;
  actions?: string[];
  signal?: AbortSignal;
  fallback?: ReactNode;
  onUpdate?: (update: unknown) => void | Promise<void>;
  onError?: (error: Error) => void;
}): ReactElement | null;

export declare function useOpenUIRuntime(): OpenUIRuntime;
