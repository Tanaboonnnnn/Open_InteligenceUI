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

/** Host-owned runtime state and action dispatcher. Instructions must already be compiled. */
export class OpenUIRuntime {
  constructor({ actions = {}, limits = {} } = {}) {
    this.actions = actions instanceof Map ? new Map(actions) : new Map(Object.entries(actions));
    this.limits = { maxNodes: limits.maxNodes ?? 5000, maxDepth: limits.maxDepth ?? 64, maxActionBytes: limits.maxActionBytes ?? 65536 };
    this.tree = [];
  }

  apply(instructions) {
    if (!Array.isArray(instructions)) throw new TypeError('instructions must be an array');
    validateTree(instructions, this.limits);
    this.tree = reconcileList(this.tree, instructions);
    return this.tree;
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
    try { serialized = JSON.stringify(input ?? null); }
    catch { throw new RuntimeError('Action input must be JSON-serializable'); }
    if (serialized.length > this.limits.maxActionBytes) throw new RuntimeError('Action input exceeds the configured size limit');
    return this.actions.get(action)(input);
  }
}
