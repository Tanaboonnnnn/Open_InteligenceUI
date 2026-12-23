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
    this.baseTree = [];
    this.baseSource = { instructions: this.baseInstructions, tree: this.baseTree };
    this.regions = new Map();
  }

  /** Limits and duplicate sibling keys are enforced per independent document. */
  validate(instructions) {
    if (!Array.isArray(instructions)) throw new TypeError('instructions must be an array');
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
    let serialized;
    let safeInput;
    try { safeInput = safeActionPayload(input ?? null); serialized = JSON.stringify(safeInput); }
    catch (error) { if (error instanceof RuntimeError) throw error; throw new RuntimeError('Action input must be JSON-serializable'); }
    if (new TextEncoder().encode(serialized).length > this.limits.maxActionBytes) throw new RuntimeError('Action input exceeds the configured size limit');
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
