import { evaluateExpression } from '../../compiler/src/expression.js';

/**
 * Create a React renderer for validated OpenUI instructions.
 * React is injected so the core and adapter contract remain independently testable.
 */
export function createReactRenderer({ React, components, runtime, data = {} }) {
  if (!React?.createElement) throw new TypeError('A React implementation is required');
  if (!components || typeof components !== 'object') throw new TypeError('A host component map is required');

  function renderNode(node) {
    if (node.op === 'text') return node.value;
    if (node.op === 'expression') return toRenderable(evaluateExpression(node.expression, data));
    if (node.op !== 'component') throw new TypeError(`Unknown runtime instruction: ${node.op}`);

    if (!Object.hasOwn(components, node.name)) throw new Error(`React component "${node.name}" is not registered by the host`);
    const entry = components[node.name];
    const Component = typeof entry === 'function' || typeof entry === 'string' ? entry : entry?.component;
    if (!Component) throw new Error(`React component "${node.name}" is not registered by the host`);

    const props = {};
    for (const [name, value] of Object.entries(node.props ?? {})) {
      if (name === 'key' || name === 'action') continue;
      props[name] = value && typeof value === 'object' && value.kind === 'expression'
        ? toRenderable(evaluateExpression(value.ast, data))
        : value;
    }
    if (node.key !== undefined) props.key = node.key;
    if (node.props?.action !== undefined) {
      if (!runtime) throw new Error('An OpenUI runtime is required for action-enabled components');
      const action = node.props.action;
      props.onClick = event => runtime.dispatch(action, { key: node.key, value: event?.currentTarget?.value });
    }
    const children = (node.children ?? []).map(renderNode);
    return React.createElement(Component, props, ...children);
  }

  return {
    render(instructions) {
      if (!Array.isArray(instructions)) throw new TypeError('instructions must be an array');
      return instructions.map(renderNode);
    },
  };
}

function toRenderable(value) {
  if (value === null || value === undefined || typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(toRenderable);
  if (typeof value === 'object') return JSON.stringify(sanitizeData(value));
  return '';
}

function sanitizeData(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) throw new TypeError('Cyclic expression data cannot be rendered');
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) throw new TypeError('Only plain expression data can be rendered');
  seen.add(value);
  const output = Array.isArray(value) ? [] : Object.create(null);
  for (const key of Object.keys(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new TypeError(`Forbidden expression data property: ${key}`);
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) throw new TypeError('Accessor expression data cannot be rendered');
    output[key] = sanitizeData(descriptor.value, seen);
  }
  seen.delete(value);
  return output;
}
