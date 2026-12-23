import type { ComponentDefinition, CompileLimits } from '@open-inteligenceui/compiler';
import type { OpenUIRuntime } from '@open-inteligenceui/runtime';
import type { RegionStreamEvent } from './protocol.js';

export interface RegionStreamUpdate {
  readonly seq: number;
  readonly op: RegionStreamEvent['op'];
  /** Current aggregate host runtime tree, not model-visible data. */
  readonly tree: unknown[];
}
export interface RegionStreamOptions {
  source: AsyncIterable<RegionStreamEvent>;
  runtime: Pick<OpenUIRuntime, 'tree' | 'applyRegion' | 'patchRegion' | 'removeRegion'>;
  owner: symbol | object;
  components?: Map<string, ComponentDefinition> | Record<string, ComponentDefinition>;
  actions?: string[];
  resources?: string[];
  limits?: CompileLimits;
  signal?: AbortSignal;
  /** Awaited before pulling the next event. Host callbacks must honor cancellation themselves. */
  onUpdate?: (update: RegionStreamUpdate) => void;
  maxFrames?: number;
  /** UTF-8 byte budget for the event's source and key strings combined. */
  maxPayloadBytes?: number;
  /** Cumulative source+key UTF-8 bytes over this stream, default 1 MiB. */
  maxTotalPayloadBytes?: number;
}
export declare function runRegionStream(options: RegionStreamOptions): Promise<{ frames: number; tree: unknown[] }>;
