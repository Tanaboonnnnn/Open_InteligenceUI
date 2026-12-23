export interface RuntimeLimits { maxNodes?: number; maxDepth?: number; maxActionBytes?: number; maxActionDepth?: number }
export declare class RuntimeError extends Error {}
export declare class OpenUIRuntime {
  constructor(options?: { actions?: Map<string, (input: unknown) => unknown> | Record<string, (input: unknown) => unknown>; limits?: RuntimeLimits; onDispose?: (node: unknown) => void });
  tree: unknown[];
  validate(instructions: unknown[]): unknown[];
  apply(instructions: unknown[]): unknown[];
  validateRegion(owner: symbol | object, instructions: unknown[]): unknown[];
  applyRegion(owner: symbol | object, instructions: unknown[]): unknown[];
  getRegionTree(owner: symbol | object): unknown[];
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

export interface ResourceReference { readonly kind: 'resource'; readonly id: string }
export type ResourceErrorCode = 'INVALID_REFERENCE' | 'RESOURCE_NOT_GRANTED' | 'RESOURCE_BUSY' | 'RESOURCE_TIMEOUT' | 'RESOURCE_FAILED' | 'INVALID_RESULT';
export declare class ResourceError extends Error { readonly code: ResourceErrorCode; constructor(code: ResourceErrorCode, message: string) }
export declare function validateResourceReference(value: unknown): Readonly<ResourceReference>;
export type ResourceHandler = (context: { id: string; signal: AbortSignal }) => unknown | Promise<unknown>;
export declare class ResourceResolver {
  constructor(options?: { handlers?: Map<string, ResourceHandler> | Record<string, ResourceHandler>; maxConcurrent?: number; maxBytes?: number; maxDepth?: number; timeoutMs?: number });
  resolve(reference: ResourceReference, options?: { signal?: AbortSignal }): Promise<unknown>;
}

export declare function normalizeJSONData(value: unknown, options?: { maxBytes?: number; maxDepth?: number }): { value: unknown; bytes: number };
