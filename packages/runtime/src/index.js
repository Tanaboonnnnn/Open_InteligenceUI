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

function safeActionPayload(value, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new RuntimeError('Action input numbers must be finite');
    return value;
  }
  if (typeof value !== 'object') throw new RuntimeError('Action input must contain only JSON values');
  if (seen.has(value)) throw new RuntimeError('Action input must not contain cycles');
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) throw new RuntimeError('Action input must use plain data objects');
  seen.add(value);
  const output = Array.isArray(value) ? [] : Object.create(null);
  for (const key of Object.keys(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new RuntimeError(`Forbidden action input property "${key}"`);
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) throw new RuntimeError('Action input accessors are forbidden');
    output[key] = safeActionPayload(descriptor.value, seen);
  }
  seen.delete(value);
  return output;
}

/** Host-owned runtime state and action dispatcher. Instructions must already be compiled. */
export class OpenUIRuntime {
  constructor({ actions = {}, limits = {}, onDispose } = {}) {
    this.actions = actions instanceof Map ? new Map(actions) : new Map(Object.entries(actions));
    this.limits = { maxNodes: limits.maxNodes ?? 5000, maxDepth: limits.maxDepth ?? 64, maxActionBytes: limits.maxActionBytes ?? 65536 };
    this.onDispose = typeof onDispose === 'function' ? onDispose : () => {};
    this.tree = [];
    this.baseInstructions = [];
    this.regions = new Map();
  }

  /** Pure preflight: validates a candidate without altering state or running cleanup. */
  validate(instructions) {
    if (!Array.isArray(instructions)) throw new TypeError('instructions must be an array');
    validateTree(instructions, this.limits);
    return instructions;
  }

  commit(instructions) {
    const previous = this.tree;
    this.tree = reconcileList(previous, instructions);
    const nextKeys = collectKeyedNodes(this.tree);
    this.disposeRemoved(previous, nextKeys);
    return this.tree;
  }

  apply(instructions) {
    this.validate(instructions);
    const result = this.commit(instructions);
    this.baseInstructions = instructions;
    this.regions.clear();
    return result;
  }

  /** Keep independent mounted UI documents in one host-owned runtime. */
  validateRegion(owner, instructions) {
    if (owner == null) throw new TypeError('A stable region owner is required');
    this.validate(instructions);
    const nextRegions = new Map(this.regions);
    nextRegions.set(owner, instructions);
    const combined = [...this.baseInstructions, ...[...nextRegions.values()].flat()];
    this.validate(combined);
    return combined;
  }

  applyRegion(owner, instructions) {
    const combined = this.validateRegion(owner, instructions);
    const nextRegions = new Map(this.regions);
    nextRegions.set(owner, instructions);
    const result = this.commit(combined);
    this.regions = nextRegions;
    return result;
  }

  clearRegion(owner) {
    if (!this.regions.has(owner)) return this.tree;
    const nextRegions = new Map(this.regions);
    nextRegions.delete(owner);
    const combined = [...this.baseInstructions, ...[...nextRegions.values()].flat()];
    this.validate(combined);
    const result = this.commit(combined);
    this.regions = nextRegions;
    return result;
  }

  patch(key, replacement) {
    if (replacement?.op !== 'component' || replacement.key !== key) throw new RuntimeError('Replacement must be a component with the same stable key');
    let matches = 0;
    const pendingDisposals = [];
    const walk = nodes => nodes.map(node => {
      if (node.op !== 'component') return node;
      if (node.key === key) {
        matches++;
        const sameType = node.name === replacement.name;
        if (!sameType) pendingDisposals.push(node);
        return { ...replacement, children: reconcileList(node.children ?? [], replacement.children ?? []), state: sameType ? node.state : Object.create(null) };
      }
      return { ...node, children: walk(node.children ?? []) };
    });
    const next = walk(this.tree);
    if (matches !== 1) throw new RuntimeError(matches ? `Component key "${key}" is ambiguous` : `Component key "${key}" was not found`);
    validateTree(next, this.limits);
    this.tree = next;
    for (const node of pendingDisposals) this.disposeTree(node);
    return this.tree;
  }

  remove(key) {
    let matches = 0; let removed;
    const walk = nodes => nodes.flatMap(node => {
      if (node.op !== 'component') return [node];
      if (node.key === key) { matches++; removed = node; return []; }
      return [{ ...node, children: walk(node.children ?? []) }];
    });
    const next = walk(this.tree);
    if (matches !== 1) throw new RuntimeError(matches ? `Component key "${key}" is ambiguous` : `Component key "${key}" was not found`);
    this.disposeTree(removed);
    this.tree = next;
    return removed;
  }

  disposeTree(node) {
    for (const child of node.children ?? []) if (child.op === 'component') this.disposeTree(child);
    this.onDispose(node);
  }

  disposeRemoved(nodes, nextKeys) {
    for (const node of nodes) if (node.op === 'component') {
      const identity = node.key === undefined ? undefined : `${node.key}:${node.name}`;
      if (identity !== undefined && !nextKeys.has(identity)) this.disposeTree(node);
      else this.disposeRemoved(node.children ?? [], nextKeys);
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
    const matches = [];
    const walk = nodes => nodes.forEach(node => {
      if (node.op === 'component') {
        if (node.key === key) matches.push(node);
        walk(node.children ?? []);
      }
    });
    walk(this.tree);
    if (matches.length !== 1) throw new RuntimeError(matches.length ? `Component key "${key}" is ambiguous` : `Component key "${key}" was not found`);
    return matches[0];
  }

  async dispatch(action, input) {
    if (typeof action !== 'string' || !this.actions.has(action)) throw new RuntimeError(`Action "${String(action)}" is not granted by the host`);
    let serialized;
    let safeInput;
    try { safeInput = safeActionPayload(input ?? null); serialized = JSON.stringify(safeInput); }
    catch (error) { if (error instanceof RuntimeError) throw error; throw new RuntimeError('Action input must be JSON-serializable'); }
    if (new TextEncoder().encode(serialized).length > this.limits.maxActionBytes) throw new RuntimeError('Action input exceeds the configured size limit');
    return this.actions.get(action)(safeInput);
  }
}

function collectKeyedNodes(nodes, result = new Map()) {
  for (const node of nodes) if (node.op === 'component') {
    if (node.key !== undefined) result.set(`${node.key}:${node.name}`, node);
    collectKeyedNodes(node.children ?? [], result);
  }
  return result;
}
