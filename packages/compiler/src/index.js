import { parseDocument, ParseError } from '../../parser/src/index.js';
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

/** Validate parsed UI against host-owned component/action registries. Never executes model code. */
export function compileDocument(source, options = {}) {
  const parsed = parseDocument(source);
  if (parsed.status === 'pending') return { status: 'pending', pending: parsed.pending };
  return compileNodes(parsed.nodes, options);
}

/** Compile an already parsed AST fragment, useful for incremental streaming. */
export function compileNodes(nodes, options = {}) {
  if (!Array.isArray(nodes)) throw new TypeError('nodes must be an array');
  const registry = normalizeRegistry(options.components ?? {});
  const actions = new Set(options.actions ?? []);

  function compileNode(node) {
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
    const allowed = new Set(definition.props ?? []);
    const required = definition.requiredProps ?? [];
    const props = Object.create(null);
    for (const [name, value] of Object.entries(node.props)) {
      if (!allowed.has(name)) throw new CompileError(`Property "${name}" is not allowed on <${node.name}>`, node);
      if (name === 'action') {
        if (value.type !== 'Literal' || typeof value.value !== 'string') throw new CompileError('Action must be a string literal', node);
        if (!actions.has(value.value)) throw new CompileError(`Action "${value.value}" is not granted by the host`, node);
        props[name] = value.value;
      } else if (value.type === 'Expression') {
        try { props[name] = { kind: 'expression', ast: parseExpression(value.source) }; }
        catch (error) { throw new CompileError(`Invalid expression for property "${name}": ${error.message}`, node); }
      } else props[name] = value.value;
    }
    for (const name of required) if (!Object.hasOwn(props, name)) throw new CompileError(`Required property "${name}" is missing on <${node.name}>`, node);
    return { op: 'component', name: node.name, key: typeof props.key === 'string' ? props.key : undefined, props, children: node.children.map(compileNode), span: node.span };
  }

  try {
    return { status: 'complete', instructions: nodes.map(compileNode) };
  } catch (error) {
    if (error instanceof CompileError) throw error;
    if (error instanceof ParseError) throw error;
    throw new CompileError(error.message);
  }
}
