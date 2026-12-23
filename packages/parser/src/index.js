/**
 * Small, non-evaluating JSX-like parser. Expressions are retained as source
 * strings and must be validated by the compiler before any interpretation.
 */
export class ParseError extends Error {
  constructor(message, offset, source) {
    const before = source.slice(0, offset);
    const line = before.split('\n').length;
    const column = offset - before.lastIndexOf('\n');
    super(`${message} (line ${line}, column ${column})`);
    this.name = 'ParseError';
    this.offset = offset;
    this.line = line;
    this.column = column;
  }
}

class PendingInput extends Error {
  constructor(offset) { super('Input is incomplete'); this.offset = offset; }
}

class Parser {
  constructor(source, limits) {
    this.source = source; this.i = 0; this.limits = limits; this.nodes = 0;
    this.lineStarts = [0];
    for (let index = 0; index < source.length; index++) if (source.charCodeAt(index) === 10) this.lineStarts.push(index + 1);
  }
  get done() { return this.i >= this.source.length; }
  peek(n = 0) { return this.source[this.i + n]; }
  starts(value) { return this.source.startsWith(value, this.i); }
  position(offset) {
    let low = 0; let high = this.lineStarts.length;
    while (low + 1 < high) {
      const middle = (low + high) >>> 1;
      if (this.lineStarts[middle] <= offset) low = middle; else high = middle;
    }
    return { offset, line: low + 1, column: offset - this.lineStarts[low] + 1 };
  }
  span(start, end) { return { start: this.position(start), end: this.position(end) }; }
  fail(message, offset = this.i) { throw new ParseError(message, offset, this.source); }
  need() { throw new PendingInput(this.i); }
  skipSpace() { while (/\s/.test(this.peek() ?? '') && !this.done) this.i++; }
  readName() {
    const start = this.i;
    if (this.done) this.need();
    if (!/[A-Za-z_$]/.test(this.peek() ?? '')) this.fail('Expected identifier');
    this.i++;
    while (/[A-Za-z0-9_$:.-]/.test(this.peek() ?? '') && !this.done) this.i++;
    return this.source.slice(start, this.i);
  }
  readString() {
    const quote = this.peek();
    const start = this.i++;
    let value = '';
    while (!this.done) {
      const ch = this.peek(); this.i++;
      if (ch === quote) return { type: 'Literal', value, raw: this.source.slice(start, this.i) };
      if (ch === '\\') {
        if (this.done) this.need();
        const escaped = this.peek(); this.i++;
        const map = { n: '\n', r: '\r', t: '\t', '\\': '\\', '"': '"', "'": "'" };
        value += map[escaped] ?? escaped;
      } else value += ch;
    }
    this.need();
  }
  readExpression() {
    const open = this.i++;
    const contentStart = this.i;
    let depth = 1, quote = null, escaped = false;
    while (!this.done) {
      const ch = this.peek(); this.i++;
      if (quote) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
      if (ch === '{') depth++;
      if (ch === '}' && --depth === 0) {
        const raw = this.source.slice(contentStart, this.i - 1);
        if (!raw.trim()) this.fail('Empty expression', open);
        return { type: 'Expression', source: raw.trim(), span: this.span(open, this.i) };
      }
      if (ch === '}' && depth < 0) this.fail('Unexpected closing brace');
    }
    this.need();
  }
  readValue() {
    const ch = this.peek();
    if (ch === '"' || ch === "'") return this.readString();
    if (ch === '{') return this.readExpression();
    const start = this.i;
    while (!this.done && !/[\s>]/.test(this.peek()) && !this.starts('/>')) this.i++;
    if (start === this.i) this.fail('Expected attribute value');
    const raw = this.source.slice(start, this.i);
    if (raw === 'true' || raw === 'false') return { type: 'Literal', value: raw === 'true', raw };
    if (raw === 'null') return { type: 'Literal', value: null, raw };
    if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw)) return { type: 'Literal', value: Number(raw), raw };
    this.fail('Unquoted attribute values are not allowed', start);
  }
  readOpeningTag() {
    if (this.peek() !== '<') this.fail('Expected opening tag');
    const start = this.i++;
    if (this.peek() === '/') this.fail('Unexpected closing tag', start);
    const name = this.readName();
    if (!/^[A-Z]/.test(name)) this.fail(`Unsupported element <${name}>`, start);
    const props = Object.create(null);
    let selfClosing = false;
    while (true) {
      this.skipSpace();
      if (this.done) this.need();
      if (this.starts('/>')) { this.i += 2; selfClosing = true; break; }
      if (this.peek() === '>') { this.i++; break; }
      const attrStart = this.i;
      const attr = this.readName();
      if (Object.hasOwn(props, attr)) this.fail(`Duplicate attribute "${attr}"`, attrStart);
      this.skipSpace();
      if (this.peek() === '=') { this.i++; this.skipSpace(); props[attr] = this.readValue(); }
      else props[attr] = { type: 'Literal', value: true, raw: '' };
    }
    return { name, props, selfClosing, span: this.span(start, this.i) };
  }
  readClosingTag() {
    if (!this.starts('</')) this.fail('Expected closing tag');
    const start = this.i; this.i += 2;
    const name = this.readName(); this.skipSpace();
    if (this.done) this.need();
    if (this.peek() !== '>') this.fail('Expected > after closing tag');
    this.i++;
    return { name, span: this.span(start, this.i) };
  }
  parseElement(depth = 0) {
    if (depth > this.limits.maxDepth) this.fail(`Maximum parse depth ${this.limits.maxDepth} exceeded`);
    const start = this.i;
    const { name, props, selfClosing } = this.readOpeningTag();
    const children = [];
    if (!selfClosing) {
      while (true) {
        if (this.done) this.need();
        if (this.starts('</')) {
          const closing = this.readClosingTag();
          if (closing.name !== name) this.fail(`Mismatched closing tag </${closing.name}> for <${name}>`, closing.span.start.offset);
          break;
        }
        children.push(...this.parseNodes(name, depth + 1));
      }
    }
    return { type: 'Component', name, props, children, selfClosing, span: this.span(start, this.i) };
  }
  parseNodes(parent = null, depth = 0) {
    const nodes = [];
    while (!this.done && !this.starts('</')) {
      if (this.peek() === '<') {
        if (this.peek(1) === '!') this.fail('Declarations and comments are not supported');
        nodes.push(this.parseElement(depth));
      } else if (this.peek() === '{') nodes.push(this.readExpression());
      else {
        const start = this.i;
        while (!this.done && this.peek() !== '<' && this.peek() !== '{') this.i++;
        nodes.push({ type: 'Text', value: this.source.slice(start, this.i), span: this.span(start, this.i) });
      }
      if (++this.nodes > this.limits.maxNodes) this.fail(`Maximum AST node count ${this.limits.maxNodes} exceeded`);
    }
    if (parent === null && this.starts('</')) this.fail('Unexpected closing tag');
    return nodes;
  }
}

function createParser(source, options = {}) {
  if (typeof source !== 'string') throw new TypeError('source must be a string');
  const limits = { maxInputBytes: options.limits?.maxInputBytes ?? 1024 * 1024, maxDepth: options.limits?.maxDepth ?? 64, maxNodes: options.limits?.maxNodes ?? 5000 };
  for (const [name, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${name} must be a nonnegative safe integer`);
  }
  if (source.length > limits.maxInputBytes || new TextEncoder().encode(source).length > limits.maxInputBytes) throw new ParseError(`Maximum input size ${limits.maxInputBytes} bytes exceeded`, 0, source);
  return new Parser(source, limits);
}

/** Parse one lexically complete opening tag, without synthesizing a closing tag. */
export function parseOpeningTag(source, options = {}) {
  const parser = createParser(source, options);
  try {
    const tag = parser.readOpeningTag();
    if (!parser.done) parser.fail('Unexpected content after opening tag');
    return tag;
  } catch (error) {
    if (error instanceof PendingInput) parser.fail('Incomplete opening tag', error.offset);
    throw error;
  }
}

/** Parse one lexically complete closing tag with the same document grammar. */
export function parseClosingTag(source, options = {}) {
  const parser = createParser(source, options);
  try {
    const tag = parser.readClosingTag();
    if (!/^[A-Z]/.test(tag.name)) parser.fail(`Unsupported element </${tag.name}>`, 0);
    if (!parser.done) parser.fail('Unexpected content after closing tag');
    return tag;
  } catch (error) {
    if (error instanceof PendingInput) parser.fail('Incomplete closing tag', error.offset);
    throw error;
  }
}

/** Parse a complete document or return pending when the current stream ends mid-node. */
export function parseDocument(source, options = {}) {
  const parser = createParser(source, options);
  try {
    const nodes = parser.parseNodes();
    return { status: 'complete', nodes, consumed: parser.i };
  } catch (error) {
    if (error instanceof PendingInput) return { status: 'pending', nodes: [], consumed: 0, pending: { offset: error.offset } };
    throw error;
  }
}
