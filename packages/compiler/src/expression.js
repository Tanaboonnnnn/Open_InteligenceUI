const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor', 'globalThis', 'window', 'document', 'global', 'process', 'require', 'module', 'Function', 'eval']);

export class ExpressionError extends Error {
  constructor(message, offset = 0) { super(`${message} at expression offset ${offset}`); this.name = 'ExpressionError'; this.offset = offset; }
}

function tokenize(source) {
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    if (/\s/.test(source[i])) { i++; continue; }
    const start = i;
    const rest = source.slice(i);
    const number = /^(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(rest);
    if (number) {
      const value = Number(number[0]);
      if (!Number.isFinite(value)) throw new ExpressionError('Numeric literal must be finite', start);
      i += number[0].length; tokens.push({ type: 'number', value, start }); continue;
    }
    const ident = /^[A-Za-z_$][\w$]*/.exec(rest);
    if (ident) {
      i += ident[0].length;
      if (FORBIDDEN.has(ident[0])) throw new ExpressionError(`Forbidden identifier "${ident[0]}"`, start);
      const literals = { true: true, false: false, null: null };
      tokens.push(Object.hasOwn(literals, ident[0]) ? { type: 'literal', value: literals[ident[0]], start } : { type: 'identifier', value: ident[0], start });
      continue;
    }
    if (source[i] === '"' || source[i] === "'") {
      const quote = source[i++]; let value = ''; let closed = false;
      while (i < source.length) {
        const ch = source[i++];
        if (ch === quote) { closed = true; break; }
        if (ch === '\\') {
          if (i >= source.length) break;
          const escaped = source[i++];
          const map = { n: '\n', r: '\r', t: '\t', '\\': '\\', '"': '"', "'": "'" };
          value += map[escaped] ?? escaped;
        } else value += ch;
      }
      if (!closed) throw new ExpressionError('Unterminated string literal', start);
      tokens.push({ type: 'literal', value, start }); continue;
    }
    const op = ['===', '!==', '>=', '<=', '==', '!=', '&&', '||', '??', '**', '>', '<', '+', '-', '*', '/', '%', '!', '?', ':', '.', '(', ')', '[', ']'].find(x => rest.startsWith(x));
    if (!op) throw new ExpressionError(`Unsupported token "${source[i]}"`, i);
    if (op === '[' || op === ']' || op === '(' || op === ')') {
      if (op === '[' || op === '(') throw new ExpressionError('Calls and computed property access are forbidden', i);
      throw new ExpressionError(`Unexpected token "${op}"`, i);
    }
    tokens.push({ type: 'operator', value: op, start }); i += op.length;
  }
  tokens.push({ type: 'eof', start: source.length });
  return tokens;
}

const PRECEDENCE = { '??': 1, '||': 2, '&&': 3, '==': 4, '!=': 4, '===': 4, '!==': 4, '>': 5, '>=': 5, '<': 5, '<=': 5, '+': 6, '-': 6, '*': 7, '/': 7, '%': 7, '**': 8 };

export function parseExpression(source) {
  if (typeof source !== 'string' || !source.trim()) throw new ExpressionError('Expression must be a non-empty string');
  const tokens = tokenize(source); let i = 0;
  const peek = () => tokens[i];
  const take = () => tokens[i++];
  function primary() {
    const token = take();
    if (token.type === 'literal') return { type: 'Literal', value: token.value };
    if (token.type === 'number') return { type: 'Literal', value: token.value };
    if (token.type === 'identifier') {
      let node = { type: 'Identifier', name: token.value };
      while (peek().value === '.') {
        take(); const property = take();
        if (property.type !== 'identifier') throw new ExpressionError('Expected a property name after .', property.start);
        if (FORBIDDEN.has(property.value)) throw new ExpressionError(`Forbidden property "${property.value}"`, property.start);
        node = { type: 'Member', object: node, property: property.value };
      }
      return node;
    }
    if (token.value === '!' || token.value === '+' || token.value === '-') return { type: 'Unary', operator: token.value, argument: expression(9) };
    if (token.value === '(') throw new ExpressionError('Parenthesized expressions are not supported in draft 0.1', token.start);
    throw new ExpressionError('Expected a literal or identifier', token.start);
  }
  function expression(min = 0) {
    let left = primary();
    while (peek().type === 'operator' && PRECEDENCE[peek().value] >= min) {
      const op = take().value; const precedence = PRECEDENCE[op];
      const right = expression(precedence + (op === '**' ? 0 : 1));
      left = { type: 'Binary', operator: op, left, right };
    }
    if (min === 0 && peek().value === '?') {
      take(); const consequent = expression();
      if (take().value !== ':') throw new ExpressionError('Expected : in conditional expression', peek().start);
      const alternate = expression();
      left = { type: 'Conditional', test: left, consequent, alternate };
    }
    return left;
  }
  const ast = expression();
  if (peek().type !== 'eof') throw new ExpressionError(`Unexpected token "${peek().value}"`, peek().start);
  return ast;
}

function safeRead(object, property) {
  if (FORBIDDEN.has(property)) throw new ExpressionError(`Forbidden property "${property}"`);
  if (object === null || typeof object !== 'object') return undefined;
  const proto = Object.getPrototypeOf(object);
  if (proto !== Object.prototype && proto !== null && !Array.isArray(object)) throw new ExpressionError('Only plain data objects may be accessed');
  if (!Object.hasOwn(object, property)) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(object, property);
  if (!descriptor || !Object.hasOwn(descriptor, 'value')) throw new ExpressionError('Accessor properties are not allowed in expression data');
  return descriptor.value;
}

function numeric(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value === null) return 0;
  if (typeof value === 'string') return Number(value);
  throw new ExpressionError('Object values cannot be coerced to numbers');
}

function primitiveString(value) {
  if (value === null) return 'null';
  if (['string', 'number', 'boolean'].includes(typeof value)) return String(value);
  throw new ExpressionError('Object values cannot be coerced to strings');
}

/** Evaluate only the AST emitted by parseExpression. No calls or ambient globals exist. */
export function evaluateExpression(ast, data = {}) {
  const visit = node => {
    switch (node.type) {
      case 'Literal': return node.value;
      case 'Identifier': return safeRead(data, node.name);
      case 'Member': return safeRead(visit(node.object), node.property);
      case 'Unary': { const value = visit(node.argument); if (node.operator === '!') return !value; if (node.operator === '+') return numeric(value); return -numeric(value); }
      case 'Conditional': return visit(node.test) ? visit(node.consequent) : visit(node.alternate);
      case 'Binary': {
        const left = visit(node.left);
        if (node.operator === '&&') return left && visit(node.right);
        if (node.operator === '||') return left || visit(node.right);
        if (node.operator === '??') return left ?? visit(node.right);
        const right = visit(node.right);
        switch (node.operator) {
          case '+': return typeof left === 'string' || typeof right === 'string' ? primitiveString(left) + primitiveString(right) : numeric(left) + numeric(right);
          case '-': return numeric(left) - numeric(right);
          case '*': return numeric(left) * numeric(right);
          case '/': return numeric(left) / numeric(right);
          case '%': return numeric(left) % numeric(right);
          case '**': return numeric(left) ** numeric(right);
          case '==': case '===': return left === right;
          case '!=': case '!==': return left !== right;
          case '>': case '>=': case '<': case '<=': {
            if (!['string', 'number'].includes(typeof left) || !['string', 'number'].includes(typeof right)) throw new ExpressionError('Relational comparisons require primitive strings or numbers');
            if (node.operator === '>') return left > right;
            if (node.operator === '>=') return left >= right;
            if (node.operator === '<') return left < right;
            return left <= right;
          }
          default: throw new ExpressionError(`Unsupported operator ${node.operator}`);
        }
      }
      default: throw new ExpressionError(`Unknown expression node ${node.type}`);
    }
  };
  return visit(ast);
}
