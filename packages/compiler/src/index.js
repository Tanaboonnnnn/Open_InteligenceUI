import { parseDocument, ParseError } from '@open-inteligenceui/parser';
import { parseExpression } from './expression.js';

export class CompileError extends Error {
  constructor(message, node) {
    const at = node?.span?.start;
    super(at ? `${message} (line ${at.line}, column ${at.column})` : message);
    this.name = 'CompileError';
    this.span = node?.span;
  }
}

function normalizeRegistry(registry) {
  if (registry instanceof Map) return registry;
  if (registry && typeof registry === 'object' && (Object.getPrototypeOf(registry) === Object.prototype || Object.getPrototypeOf(registry) === null)) return new Map(Object.entries(registry));
  throw new TypeError('registry must be a Map or a plain object');
}

function validateLiteralProperty(name, value, schema, node) {
  const actualType = value === null ? 'null' : typeof value;
  if (schema.type && !['any', actualType].includes(schema.type)) throw new CompileError(`Property "${name}" must be ${schema.type}; received ${actualType}`, node);
  if (schema.enum && !schema.enum.includes(value)) throw new CompileError(`Property "${name}" must be one of: ${schema.enum.join(', ')}`, node);
  if (typeof value === 'number') {
    if (schema.min !== undefined && value < schema.min) throw new CompileError(`Property "${name}" is below its minimum`, node);
    if (schema.max !== undefined && value > schema.max) throw new CompileError(`Property "${name}" exceeds its maximum`, node);
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) throw new CompileError(`Property "${name}" is shorter than its minimum length`, node);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) throw new CompileError(`Property "${name}" exceeds its maximum length`, node);
  }
}

/** Validate parsed UI against host-owned component/action registries. Never executes model code. */
export function compileDocument(source, options = {}) {
  const parsed = parseDocument(source, { limits: {
    maxInputBytes: options.limits?.maxInputBytes,
    maxDepth: options.limits?.maxParseDepth,
    maxNodes: options.limits?.maxParseNodes,
  } });
  if (parsed.status === 'pending') return { status: 'pending', pending: parsed.pending };
  return compileNodes(parsed.nodes, options);
}

/** Compile an already parsed AST fragment, useful for incremental streaming. */
export function compileNodes(nodes, options = {}) {
  if (!Array.isArray(nodes)) throw new TypeError('nodes must be an array');
  const registry = normalizeRegistry(options.components ?? {});
  const actions = new Set(options.actions ?? []);
  const limits = { maxNodes: options.limits?.maxNodes ?? 5000, maxDepth: options.limits?.maxDepth ?? 64, maxExpressionLength: options.limits?.maxExpressionLength ?? 4096, maxProps: options.limits?.maxProps ?? 64 };
  let nodeCount = 0;

  function compileNode(node, depth = 0) {
    if (depth > limits.maxDepth) throw new CompileError(`Maximum compile depth ${limits.maxDepth} exceeded`, node);
    if (++nodeCount > limits.maxNodes) throw new CompileError(`Maximum compile node count ${limits.maxNodes} exceeded`, node);
    if (node.type === 'Text') return { op: 'text', value: node.value, span: node.span };
    if (node.type === 'Expression') {
      let expression;
      try { expression = parseExpression(node.source); }
      catch (error) { throw new CompileError(`Invalid expression: ${error.message}`, node); }
      return { op: 'expression', expression, span: node.span };
    }
    if (node.type !== 'Component') throw new CompileError(`Unknown AST node ${node.type}`, node);
    const definition = registry.get(node.name);
    if (!definition) throw new CompileError(`Component <${node.name}> is not registered`, node);
    const propSchemas = Array.isArray(definition.props)
      ? new Map(definition.props.map(name => [name, { type: 'any' }]))
      : definition.props && typeof definition.props === 'object'
        ? new Map(Object.entries(definition.props))
        : new Map();
    const required = new Set([...(definition.requiredProps ?? []), ...[...propSchemas].filter(([, schema]) => schema?.required).map(([name]) => name)]);
    const props = Object.create(null);
    if (Object.keys(node.props).length > limits.maxProps) throw new CompileError(`Maximum prop count ${limits.maxProps} exceeded`, node);
    for (const [name, value] of Object.entries(node.props)) {
      const schema = propSchemas.get(name);
      if (!schema) throw new CompileError(`Property "${name}" is not allowed on <${node.name}>`, node);
      if (name === 'action') {
        if (value.type !== 'Literal' || typeof value.value !== 'string') throw new CompileError('Action must be a string literal', node);
        if (schema.type && !['any', 'string'].includes(schema.type)) throw new CompileError('Action property must use a string schema', node);
        if (schema.enum && !schema.enum.includes(value.value)) throw new CompileError(`Action must be one of: ${schema.enum.join(', ')}`, node);
        if (!actions.has(value.value)) throw new CompileError(`Action "${value.value}" is not granted by the host`, node);
        props[name] = value.value;
      } else if (value.type === 'Expression') {
        if (value.source.length > limits.maxExpressionLength) throw new CompileError(`Expression exceeds ${limits.maxExpressionLength} characters`, node);
        try {
          const ast = parseExpression(value.source);
          if (ast.type === 'Literal') validateLiteralProperty(name, ast.value, schema, node);
          else if (schema.type && !['any', 'expression'].includes(schema.type)) throw new CompileError(`Property "${name}" requires a ${schema.type} literal or a statically typed expression`, node);
          props[name] = { kind: 'expression', ast };
        }
        catch (error) { throw new CompileError(`Invalid expression for property "${name}": ${error.message}`, node); }
      } else {
        validateLiteralProperty(name, value.value, schema, node);
        props[name] = value.value;
      }
    }
    for (const name of required) if (!Object.hasOwn(props, name)) throw new CompileError(`Required property "${name}" is missing on <${node.name}>`, node);
    return { op: 'component', name: node.name, key: typeof props.key === 'string' ? props.key : undefined, props, children: node.children.map(child => compileNode(child, depth + 1)), span: node.span };
  }

  try {
    return { status: 'complete', instructions: nodes.map(node => compileNode(node, 0)) };
  } catch (error) {
    if (error instanceof CompileError) throw error;
    if (error instanceof ParseError) throw error;
    throw new CompileError(error.message);
  }
}
