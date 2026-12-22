export interface RuntimeLimits { maxNodes?: number; maxDepth?: number; maxActionBytes?: number }
export declare class RuntimeError extends Error {}
export declare class OpenUIRuntime {
  constructor(options?: { actions?: Map<string, (input: unknown) => unknown> | Record<string, (input: unknown) => unknown>; limits?: RuntimeLimits; onDispose?: (node: unknown) => void });
  tree: unknown[];
  apply(instructions: unknown[]): unknown[];
  patch(key: string, replacement: unknown): unknown[];
  remove(key: string): unknown;
  getState<T>(key: string, slot: string, fallback: T): T;
  setState<T>(key: string, slot: string, value: T): T;
  dispatch(action: string, input: unknown): Promise<unknown>;
}
