export interface RuntimeLimits { maxNodes?: number; maxDepth?: number; maxActionBytes?: number }
export declare class RuntimeError extends Error {}
export declare class OpenUIRuntime {
  constructor(options?: { actions?: Map<string, (input: unknown) => unknown> | Record<string, (input: unknown) => unknown>; limits?: RuntimeLimits; onDispose?: (node: unknown) => void });
  tree: unknown[];
  validate(instructions: unknown[]): unknown[];
  apply(instructions: unknown[]): unknown[];
  validateRegion(owner: symbol | object, instructions: unknown[]): unknown[];
  applyRegion(owner: symbol | object, instructions: unknown[]): unknown[];
  clearRegion(owner: symbol | object): unknown[];
  patch(key: string, replacement: unknown): unknown[];
  remove(key: string): unknown;
  patchRegion(owner: symbol | object, key: string, replacement: unknown): unknown[];
  removeRegion(owner: symbol | object, key: string): unknown;
  getState<T>(key: string, slot: string, fallback: T): T;
  setState<T>(key: string, slot: string, value: T): T;
  getRegionState<T>(owner: symbol | object, key: string, slot: string, fallback: T): T;
  setRegionState<T>(owner: symbol | object, key: string, slot: string, value: T): T;
  dispatch(action: string, input: unknown): Promise<unknown>;
}
