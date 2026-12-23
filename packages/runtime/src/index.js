export class RuntimeError extends Error {
  constructor(message) { super(message); this.name = 'RuntimeError'; }
}

function validateTree(nodes, limits) {
  let count = 0;
  function visit(items, depth) {
    if (depth > limits.maxDepth) throw new RuntimeError(`Maximum component depth ${limits.maxDepth} exceeded`);
    const keys = new Set();
    for (const node of items) {
      if (++count > limits.maxNodes) throw new RuntimeError(`Maximum node count ${limits.maxNodes} exceeded`);
      if (node.op === 'component') {
        if (node.key !== undefined) {
          if (keys.has(node.key)) throw new RuntimeError(`Duplicate sibling key "${node.key}"`);
          keys.add(node.key);
        }
        visit(node.children ?? [], depth + 1);
      }
    }
  }
  visit(nodes, 1);
}

function reconcileList(previous, next) {
  const oldByIdentity = new Map();
  previous.forEach((node, index) => oldByIdentity.set(identity(node, index), node));
  return next.map((node, index) => {
    const old = oldByIdentity.get(identity(node, index));
    if (node.op !== 'component') return { ...node };
    const children = reconcileList(old?.children ?? [], node.children ?? []);
    return { ...node, children, state: old?.state ?? Object.create(null) };
  });
}

function identity(node, index) {
  return node.op === 'component' && node.key !== undefined
    ? `key:${node.key}:${node.name}`
    : `index:${index}:${node.op}:${node.name ?? ''}`;
}

const payloadEncoder = new TextEncoder();

function validateResourceLimits(limits) {
  for (const [name, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${name} must be a nonnegative safe integer`);
  }
}

function charge(budget, bytes) {
  if (bytes > budget.remaining) throw new RuntimeError('Action input exceeds the configured size limit');
  budget.remaining -= bytes;
}

function chargeString(budget, value) {
  // Quoted JSON cannot be shorter in UTF-8 bytes than its input code units + quotes.
  // Reject obvious oversize values before building an escaped or encoded copy.
  if (value.length + 2 > budget.remaining) throw new RuntimeError('Action input exceeds the configured size limit');
  charge(budget, payloadEncoder.encode(JSON.stringify(value)).length);
}

function safeActionPayload(value, budget, maxDepth, depth = 0, seen = new WeakSet()) {
  if (depth > maxDepth) throw new RuntimeError('Action input exceeds the configured depth limit');
  if (typeof value === 'string') { chargeString(budget, value); return value; }
  if (value === null || typeof value === 'boolean' || typeof value === 'number') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new RuntimeError('Action input numbers must be finite');
    charge(budget, JSON.stringify(value).length);
    return value;
  }
  if (typeof value !== 'object') throw new RuntimeError('Action input must contain only JSON values');
  if (seen.has(value)) throw new RuntimeError('Action input must not contain cycles');
  const array = Array.isArray(value);
  const proto = Object.getPrototypeOf(value);
  if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null) {
    throw new RuntimeError('Action input must use plain data objects and arrays');
  }
  seen.add(value);
  charge(budget, 2); // enclosing brackets or braces
  // A sparse array's length can be enormous even if it has no own keys. JSON
  // serialization would expand the holes before the old byte check.
  if (array && value.length > budget.remaining) throw new RuntimeError('Action input exceeds the configured size limit');
  const keys = Object.keys(value);
  if (array) {
    // Named properties are omitted by JSON.stringify but were previously copied
    // into the dispatched array, bypassing the serialized payload limit.
    if (keys.some(key => !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length)) {
      throw new RuntimeError('Action input array has unsupported named properties');
    }
    if (keys.length !== value.length) throw new RuntimeError('Action input arrays must be dense');
  }
  const output = array ? [] : Object.create(null);
  for (const [index, key] of keys.entries()) {
    if (index > 0) charge(budget, 1); // comma
    if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new RuntimeError(`Forbidden action input property "${key}"`);
    if (!array) { chargeString(budget, key); charge(budget, 1); } // colon
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) throw new RuntimeError('Action input accessors are forbidden');
    output[key] = safeActionPayload(descriptor.value, budget, maxDepth, depth + 1, seen);
  }
  seen.delete(value);
  return output;
}

/** Shared bounded JSON-data normalization for host-owned adapters. */
export function normalizeJSONData(value, { maxBytes = 65536, maxDepth = 64 } = {}) {
  validateResourceLimits({ maxBytes, maxDepth });
  const data = safeActionPayload(value, { remaining: maxBytes }, maxDepth);
  const bytes = payloadEncoder.encode(JSON.stringify(data)).length;
  if (bytes > maxBytes) throw new RuntimeError('Action input exceeds the configured size limit');
  return { value: data, bytes };
}

/** Host-owned runtime state and action dispatcher. Instructions must already be compiled. */
export class OpenUIRuntime {
  constructor({ actions = {}, limits = {}, onDispose } = {}) {
    this.actions = actions instanceof Map ? new Map(actions) : new Map(Object.entries(actions));
    this.limits = { maxNodes: limits.maxNodes ?? 5000, maxDepth: limits.maxDepth ?? 64, maxActionBytes: limits.maxActionBytes ?? 65536, maxActionDepth: limits.maxActionDepth ?? 64 };
    validateResourceLimits(this.limits);
    this.onDispose = typeof onDispose === 'function' ? onDispose : () => {};
    this.tree = [];
    this.baseInstructions = [];
    this.baseTree = [];
    this.baseSource = { instructions: this.baseInstructions, tree: this.baseTree };
    this.regions = new Map();
  }

  /** Limits and duplicate sibling keys are enforced per independent document. */
  validate(instructions) {
    if (!Array.isArray(instructions)) throw new TypeError('instructions must be an array');
    validateResourceLimits(this.limits);
    validateTree(instructions, this.limits);
    return instructions;
  }

  refreshTree() {
    this.tree = [...this.baseTree, ...[...this.regions.values()].flatMap(region => region.tree)];
    return this.tree;
  }

  /** Applying a root document never silently destroys independently owned regions. */
  commit(instructions) {
    this.validate(instructions);
    const previous = this.baseTree;
    const next = reconcileList(previous, instructions);
    this.baseInstructions = instructions;
    this.baseTree = next;
    this.baseSource.instructions = instructions;
    this.baseSource.tree = next;
    this.refreshTree();
    this.disposeRemoved(previous, next);
    return this.tree;
  }

  apply(instructions) {
    return this.commit(instructions);
  }

  /** Preflight is side-effect free; SSR may safely validate a single document. */
  validateRegion(owner, instructions) {
    if (owner == null) throw new TypeError('A stable region owner is required');
    return this.validate(instructions);
  }

  applyRegion(owner, instructions) {
    this.validateRegion(owner, instructions);
    const previous = this.regions.get(owner)?.tree ?? [];
    const next = reconcileList(previous, instructions);
    this.regions.set(owner, { instructions, tree: next });
    this.refreshTree();
    this.disposeRemoved(previous, next);
    return this.tree;
  }

  /** Return only the selected host-owned region, never the aggregate tree. */
  getRegionTree(owner) {
    return this.regions.get(owner)?.tree ?? [];
  }

  clearRegion(owner) {
    const previous = this.regions.get(owner);
    if (!previous) return this.tree;
    this.regions.delete(owner);
    this.refreshTree();
    this.disposeRemoved(previous.tree, []);
    return this.tree;
  }

  /** Without an owner, a key must be unique across all documents. */
  locate(key, owner) {
    const sources = owner === undefined
      ? [this.baseSource, ...this.regions.values()]
      : [this.regions.get(owner)].filter(Boolean);
    let match = null;
    let count = 0;
    for (const source of sources) {
      for (const node of findKeyedNodes(source.tree, key)) { match = { source, node }; count++; }
    }
    if (count !== 1) throw new RuntimeError(count ? `Component key "${key}" is ambiguous` : `Component key "${key}" was not found`);
    return match;
  }

  change(key, replacement, owner, remove) {
    const { source, node } = this.locate(key, owner);
    const next = replaceKeyedNode(source.instructions, key, replacement, remove);
    if (next.count !== 1) throw new RuntimeError(`Component key "${key}" is ambiguous`);
    // Validate before any state or disposal effects.
    this.validate(next.instructions);
    const prior = source.tree;
    const updated = reconcileList(prior, next.instructions);
    source.instructions = next.instructions;
    source.tree = updated;
    if (source === this.baseSource) {
      this.baseInstructions = next.instructions;
      this.baseTree = updated;
    }
    this.refreshTree();
    this.disposeRemoved(prior, updated);
    return remove ? node : this.tree;
  }

  patch(key, replacement) {
    if (replacement?.op !== 'component' || replacement.key !== key) throw new RuntimeError('Replacement must be a component with the same stable key');
    return this.change(key, replacement, undefined, false);
  }

  remove(key) {
    return this.change(key, null, undefined, true);
  }

  patchRegion(owner, key, replacement) {
    if (replacement?.op !== 'component' || replacement.key !== key) throw new RuntimeError('Replacement must be a component with the same stable key');
    return this.change(key, replacement, owner, false);
  }

  removeRegion(owner, key) {
    return this.change(key, null, owner, true);
  }

  disposeTree(node) {
    for (const child of node.children ?? []) if (child.op === 'component') this.disposeTree(child);
    this.onDispose(node);
  }

  disposeRemoved(previous, next) {
    const surviving = new Map(next.map((node, index) => [identity(node, index), node]));
    for (const [index, node] of previous.entries()) {
      if (node.op !== 'component') continue;
      const retained = surviving.get(identity(node, index));
      if (!retained) this.disposeTree(node);
      else this.disposeRemoved(node.children ?? [], retained.children ?? []);
    }
  }

  getState(key, slot, fallback) {
    const node = this.findByKey(key);
    if (!Object.hasOwn(node.state, slot)) node.state[slot] = fallback;
    return node.state[slot];
  }

  setState(key, slot, value) {
    const node = this.findByKey(key);
    node.state[slot] = value;
    return value;
  }

  findByKey(key) {
    return this.locate(key).node;
  }

  getRegionState(owner, key, slot, fallback) {
    const node = this.locate(key, owner).node;
    if (!Object.hasOwn(node.state, slot)) node.state[slot] = fallback;
    return node.state[slot];
  }

  setRegionState(owner, key, slot, value) {
    this.locate(key, owner).node.state[slot] = value;
    return value;
  }

  async dispatch(action, input) {
    if (typeof action !== 'string' || !this.actions.has(action)) throw new RuntimeError(`Action "${String(action)}" is not granted by the host`);
    validateResourceLimits(this.limits);
    let safeInput;
    try { safeInput = normalizeJSONData(input ?? null, { maxBytes: this.limits.maxActionBytes, maxDepth: this.limits.maxActionDepth }).value; }
    catch (error) { if (error instanceof RuntimeError) throw error; throw new RuntimeError('Action input must be JSON-serializable'); }
    return this.actions.get(action)(safeInput);
  }
}

function findKeyedNodes(nodes, key, found = []) {
  for (const node of nodes) if (node.op === 'component') {
    if (node.key === key) found.push(node);
    findKeyedNodes(node.children ?? [], key, found);
  }
  return found;
}

function replaceKeyedNode(nodes, key, replacement, remove) {
  let count = 0;
  const walk = items => items.flatMap(node => {
    if (node.op !== 'component') return [node];
    if (node.key === key) {
      count++;
      return remove ? [] : [replacement];
    }
    return [{ ...node, children: walk(node.children ?? []) }];
  });
  const instructions = walk(nodes);
  return { instructions, count };
}

export class ResourceError extends Error {
  constructor(code, message) { super(message); this.name = 'ResourceError'; this.code = code; }
}

function isOpaqueResourceId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id);
}

/** Validate host-decoded reference data; no executable object is a sandbox boundary. */
export function validateResourceReference(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ResourceError('INVALID_REFERENCE', 'Resource reference must be a plain data object');
  }
  const proto = Object.getPrototypeOf(value);
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if ((proto !== Object.prototype && proto !== null) || Reflect.ownKeys(descriptors).length !== 2
    || !Object.hasOwn(descriptors, 'kind') || !Object.hasOwn(descriptors, 'id')
    || !Object.hasOwn(descriptors.kind, 'value') || !Object.hasOwn(descriptors.id, 'value')
    || descriptors.kind.value !== 'resource' || !isOpaqueResourceId(descriptors.id.value)) {
    throw new ResourceError('INVALID_REFERENCE', 'Expected an opaque resource reference');
  }
  return Object.freeze({ kind: 'resource', id: descriptors.id.value });
}

function resourceAbort(signal) {
  return signal?.reason?.name === 'AbortError' ? signal.reason : new DOMException('Aborted', 'AbortError');
}

/**
 * Explicit host resource broker. It never fetches a URL itself. Handlers own
 * external work and must cooperate with the signal to release their capacity.
 */
export class ResourceResolver {
  #handlers;
  #active = new Set();
  #limits;

  constructor({ handlers = {}, maxConcurrent = 4, maxBytes = 256 * 1024, maxDepth = 64, timeoutMs = 10000 } = {}) {
    this.#limits = { maxConcurrent, maxBytes, maxDepth, timeoutMs };
    validateResourceLimits(this.#limits);
    if (timeoutMs < 1 || timeoutMs > 2147483647) throw new RangeError('timeoutMs must be between 1 and 2147483647');
    this.#handlers = new Map(handlers instanceof Map ? handlers : Object.entries(handlers));
    for (const [id, handler] of this.#handlers) {
      if (!isOpaqueResourceId(id) || typeof handler !== 'function') throw new TypeError('Resource handlers require opaque ids and functions');
    }
  }

  async resolve(reference, { signal } = {}) {
    if (signal?.aborted) throw resourceAbort(signal);
    const { id } = validateResourceReference(reference);
    const handler = this.#handlers.get(id);
    if (!handler) throw new ResourceError('RESOURCE_NOT_GRANTED', 'Resource is not granted by the host');
    if (this.#active.size >= this.#limits.maxConcurrent) throw new ResourceError('RESOURCE_BUSY', 'Resource concurrency limit reached');

    const controller = new AbortController();
    const token = Symbol('resource request');
    this.#active.add(token);
    const relayAbort = () => controller.abort(resourceAbort(signal));
    signal?.addEventListener('abort', relayAbort, { once: true });
    if (signal?.aborted) relayAbort();
    const timeout = setTimeout(() => controller.abort(new ResourceError('RESOURCE_TIMEOUT', 'Resource request timed out')), this.#limits.timeoutMs);
    let abortListener;
    const interrupted = new Promise((_, reject) => {
      abortListener = () => reject(controller.signal.reason);
      if (controller.signal.aborted) abortListener();
      else controller.signal.addEventListener('abort', abortListener, { once: true });
    });
    const operation = Promise.resolve().then(async () => {
      if (controller.signal.aborted) throw controller.signal.reason;
      let value;
      try { value = await handler({ id, signal: controller.signal }); }
      catch {
        if (controller.signal.aborted) throw controller.signal.reason;
        throw new ResourceError('RESOURCE_FAILED', 'Host resource handler failed');
      }
      if (controller.signal.aborted) throw controller.signal.reason;
      try {
        return normalizeJSONData(value, { maxBytes: this.#limits.maxBytes, maxDepth: this.#limits.maxDepth }).value;
      } catch { throw new ResourceError('INVALID_RESULT', 'Host resource result must be bounded JSON data'); }
    });
    // A timed-out/aborted caller may return while an uncooperative handler is
    // still running. Do not release the actual capacity slot until it settles.
    operation.then(() => this.#active.delete(token), () => this.#active.delete(token));
    try { return await Promise.race([operation, interrupted]); }
    finally {
      clearTimeout(timeout);
      controller.signal.removeEventListener('abort', abortListener);
      signal?.removeEventListener('abort', relayAbort);
    }
  }
}
