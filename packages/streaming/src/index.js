import { parseDocument, parseOpeningTag, parseClosingTag } from '@open-inteligenceui/parser';
import { compileNodes } from '@open-inteligenceui/compiler';

export class StreamParseError extends Error {
  constructor(message, offset) { super(message); this.name = 'StreamParseError'; this.offset = offset; }
}

// A framer only recognizes boundaries. The document parser remains the
// authority for syntax, expressions, component names and resource limits.
function newFrame(source) {
  return { cursor: 0, element: source[0] === '<', mode: 'data', stack: [],
    tagStart: 0, closing: false, nameStart: 0, name: '', quote: null,
    escaped: false, braceDepth: 0, returnMode: 'data', textStart: 0, expressionStart: 0 };
}

function isNameStart(ch) { return /[A-Za-z_$]/.test(ch); }
function isNameChar(ch) { return /[A-Za-z0-9_$:.-]/.test(ch); }

function beginExpression(frame, returnMode, index) {
  frame.mode = 'expression';
  frame.returnMode = returnMode;
  frame.expressionStart = index;
  frame.braceDepth = 1;
  frame.quote = null;
  frame.escaped = false;
}

function scanFrame(source, frame, emit) {
  while (frame.cursor < source.length) {
    const i = frame.cursor;
    const ch = source[i];
    if (frame.mode === 'expression' || frame.mode === 'attributeQuote') {
      if (frame.quote) {
        if (frame.escaped) frame.escaped = false;
        else if (ch === '\\') frame.escaped = true;
        else if (ch === frame.quote) {
          frame.quote = null;
          if (frame.mode === 'attributeQuote') frame.mode = 'tag';
        }
      } else if (ch === '"' || ch === "'" || ch === '`') frame.quote = ch;
      else if (ch === '{') frame.braceDepth++;
      else if (ch === '}' && --frame.braceDepth === 0) {
        frame.mode = frame.returnMode;
        if (frame.mode === 'data') {
          emit?.('expression', source.slice(frame.expressionStart, i + 1));
          frame.textStart = i + 1;
        }
      }
    } else if (frame.mode === 'data') {
      if (ch === '<') {
        if (frame.textStart < i) emit?.('text', source.slice(frame.textStart, i));
        if (!frame.element) return i;
        frame.tagStart = i;
        frame.closing = false;
        frame.mode = 'tagStart';
      } else if (ch === '{') {
        if (frame.textStart < i) emit?.('text', source.slice(frame.textStart, i));
        beginExpression(frame, 'data', i);
      }
    } else if (frame.mode === 'tagStart' || frame.mode === 'nameStart') {
      if (frame.mode === 'tagStart' && ch === '/') {
        frame.closing = true;
        frame.mode = 'nameStart';
      } else {
        // Comments/declarations and non-name tag starts are not supported by
        // parseDocument. Reject without waiting for an arbitrary future tag.
        if (!isNameStart(ch)) throw new StreamParseError('Expected element identifier', frame.tagStart);
        frame.nameStart = i;
        frame.mode = 'name';
      }
    } else if (frame.mode === 'name') {
      if (!isNameChar(ch)) {
        frame.name = source.slice(frame.nameStart, i);
        frame.mode = 'tag';
        // The delimiter is part of the tag body, not its name.
        continue;
      }
    } else if (frame.mode === 'tag') {
      if (ch === '"' || ch === "'") {
        frame.mode = 'attributeQuote';
        frame.quote = ch;
        frame.escaped = false;
      } else if (ch === '{') beginExpression(frame, 'tag', i);
      else if (ch === '>') {
        const selfClosing = source[i - 1] === '/';
        if (frame.closing) {
          if (frame.stack.pop() !== frame.name) throw new StreamParseError(`Mismatched closing tag </${frame.name}>`, frame.tagStart);
        } else {
          // Match parseDocument's default maxDepth=64 (root depth zero).
          if (frame.stack.length > 64) throw new StreamParseError('Maximum parse depth 64 exceeded', frame.tagStart);
          if (!selfClosing) frame.stack.push(frame.name);
        }
        emit?.(frame.closing ? 'closeTag' : selfClosing ? 'selfClosingTag' : 'openTag',
          source.slice(frame.tagStart, i + 1), frame.name);
        frame.textStart = i + 1;
        frame.mode = 'data';
        if (frame.stack.length === 0) {
          frame.cursor++;
          return frame.cursor;
        }
      }
    }
    frame.cursor++;
  }
  return -1;
}

function joinsSurrogatePair(previous, chunk) {
  const high = previous.charCodeAt(previous.length - 1);
  const low = chunk.charCodeAt(0);
  return high >= 0xd800 && high <= 0xdbff && low >= 0xdc00 && low <= 0xdfff;
}

const DEFAULT_BUFFER_BYTES = 1024 * 1024;
const encoder = new TextEncoder();

function positiveLimit(name, value) {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`${name} must be a positive safe integer`);
}

// Shared transactional scanner path. The optional emitter is internal; a
// tokenizer stages lexical output locally until this whole push succeeds.
function advanceFrames(parser, chunk, emit) {
  if (parser.closed) throw new StreamParseError('Parser is already closed', parser.totalBytes);
  if (typeof chunk !== 'string') throw new TypeError('stream chunks must be strings');
  const chunkBytes = chunk.length <= parser.maxChunkBytes ? encoder.encode(chunk).length : Infinity;
  if (chunkBytes > parser.maxChunkBytes) throw new StreamParseError('Maximum input chunk size exceeded', parser.totalBytes);
  // Encoding the two surrogate halves separately counts 3 + 3 bytes,
  // whereas their concatenated code point takes 4.
  const adjustment = joinsSurrogatePair(parser.buffer, chunk) ? 2 : 0;
  const nextTotal = parser.totalBytes + chunkBytes - adjustment;
  if (nextTotal > parser.maxDocumentBytes) throw new StreamParseError('Maximum document size exceeded', nextTotal);
  let bufferedBytes = parser.bufferedBytes + chunkBytes - adjustment;
  let frame = parser.frame && { ...parser.frame, stack: [...parser.frame.stack] };
  // The combined input is bounded by the separate chunk and pending limits.
  // Check each frame, not their aggregate, so transport grouping does not
  // impose an extra limit on otherwise valid complete fragments.
  let pending = parser.buffer + chunk;
  const nodes = [];
  while (pending.length) {
    frame ??= newFrame(pending);
    const end = scanFrame(pending, frame, emit);
    if (end <= 0) break;
    const fragment = pending.slice(0, end);
    const fragmentBytes = fragment.length <= parser.maxBufferBytes ? encoder.encode(fragment).length : Infinity;
    if (fragmentBytes > parser.maxBufferBytes) throw new StreamParseError('Maximum pending buffer size exceeded', nextTotal);
    bufferedBytes -= fragmentBytes;
    const parsed = parseDocument(fragment);
    if (parsed.status !== 'complete' || parsed.consumed !== fragment.length) throw new StreamParseError('Completed stream fragment did not parse cleanly', nextTotal - encoder.encode(pending.slice(end)).length);
    nodes.push(...parsed.nodes);
    pending = pending.slice(end);
    frame = null;
  }
  if (bufferedBytes > parser.maxBufferBytes) throw new StreamParseError('Maximum pending buffer size exceeded', nextTotal);
  // Commit only after the entire push is checked. Rejected chunks must not
  // enqueue fragments or corrupt the accepted suffix.
  parser.buffer = pending;
  parser.totalBytes = nextTotal;
  parser.bufferedBytes = bufferedBytes;
  parser.frame = frame;
  return { nodes, pending: pending.length > 0, bufferedBytes };
}

/** Incremental JSX document parser. Retains only the unfinished top-level fragment. */
export class IncrementalParser {
  constructor({ maxBufferBytes = DEFAULT_BUFFER_BYTES, maxChunkBytes, maxDocumentBytes = Number.MAX_SAFE_INTEGER } = {}) {
    positiveLimit('maxBufferBytes', maxBufferBytes);
    if (maxChunkBytes === undefined) maxChunkBytes = Math.max(DEFAULT_BUFFER_BYTES, maxBufferBytes);
    positiveLimit('maxChunkBytes', maxChunkBytes);
    this.buffer = '';
    this.maxChunkBytes = maxChunkBytes;
    this.maxBufferBytes = maxBufferBytes;
    nonnegativeLimit('maxDocumentBytes', maxDocumentBytes);
    this.maxDocumentBytes = maxDocumentBytes;
    this.closed = false;
    this.totalBytes = 0;
    this.bufferedBytes = 0;
    this.frame = null;
  }

  push(chunk) {
    return advanceFrames(this, chunk);
  }

  finish() {
    if (this.closed) return { nodes: [], pending: false };
    this.closed = true;
    if (!this.buffer.length) return { nodes: [], pending: false };
    const parsed = parseDocument(this.buffer);
    if (parsed.status === 'pending') throw new StreamParseError('Stream ended with an incomplete JSX element', this.totalBytes);
    this.buffer = '';
    this.bufferedBytes = 0;
    this.frame = null;
    return { nodes: parsed.nodes, pending: false };
  }
}

function tokenPosition(position, raw) {
  let line = position.line, lastLineBreak = -1;
  for (let index = raw.indexOf('\n'); index !== -1; index = raw.indexOf('\n', index + 1)) {
    line++;
    lastLineBreak = index;
  }
  return Object.freeze({ offset: position.offset + raw.length, line,
    column: lastLineBreak === -1 ? position.column + raw.length : raw.length - lastLineBreak });
}

function collectToken(tokens, state, type, raw, name) {
  const start = state.position;
  const end = tokenPosition(start, raw);
  const token = { type, raw, span: Object.freeze({ start, end }) };
  if (name !== undefined) token.name = name;
  tokens.push(Object.freeze(token));
  state.position = end;
}

/**
 * Incremental lexical tokens with absolute UTF-16 offsets. The parser still
 * validates completed top-level frames. Tokens inside an unfinished frame are
 * provisional lexical observations, not a validated AST or executable UI.
 */
export class IncrementalTokenizer {
  #parser;
  #position = Object.freeze({ offset: 0, line: 1, column: 1 });

  constructor(options) {
    this.#parser = new IncrementalParser(options);
  }

  push(chunk) {
    const tokens = [];
    const state = { position: this.#position };
    const result = advanceFrames(this.#parser, chunk, (type, raw, name) => collectToken(tokens, state, type, raw, name));
    this.#position = state.position;
    return { tokens, pending: result.pending, bufferedBytes: result.bufferedBytes };
  }

  finish() {
    if (this.#parser.closed) return { tokens: [], pending: false };
    const { buffer, frame } = this.#parser;
    this.#parser.finish();
    const tokens = [];
    // Text at EOF is lexically complete only if the parser actually accepted
    // the remaining source. Never fabricate a closing tag or expression.
    if (frame && !frame.element && frame.mode === 'data' && frame.textStart < buffer.length) {
      const state = { position: this.#position };
      collectToken(tokens, state, 'text', buffer.slice(frame.textStart));
      this.#position = state.position;
    }
    return { tokens, pending: false };
  }
}

function absolutePosition(base, local) {
  return Object.freeze({ offset: base.offset + local.offset,
    line: base.line + local.line - 1, column: local.line === 1 ? base.column + local.column - 1 : local.column });
}

function absoluteSpan(base, span) {
  return Object.freeze({ start: absolutePosition(base, span.start), end: absolutePosition(base, span.end) });
}

function previewProps(props, base) {
  const translated = Object.create(null);
  for (const [key, value] of Object.entries(props)) {
    translated[key] = Object.freeze(value.type === 'Expression' ? { ...value, span: absoluteSpan(base, value.span) } : { ...value });
  }
  return Object.freeze(translated);
}

function componentPreview(builder, children, end, complete, closingSpan) {
  const node = { kind: 'component', name: builder.name, props: builder.props, selfClosing: builder.selfClosing,
    openingSpan: builder.openingSpan, complete, children: Object.freeze(children),
    span: Object.freeze({ start: builder.openingSpan.start, end }) };
  if (closingSpan) node.closingSpan = closingSpan;
  return Object.freeze(node);
}

function completedAST(node) {
  if (node.kind === 'text') return Object.freeze({ type: 'Text', value: node.value, span: node.span });
  if (node.kind === 'expression') return Object.freeze({ type: 'Expression', source: node.source, span: node.span });
  if (!node.complete) throw new Error('Cannot convert an open preview component to AST');
  return Object.freeze({ type: 'Component', name: node.name, props: node.props,
    children: Object.freeze(node.children.map(completedAST)), selfClosing: node.selfClosing, span: node.span });
}

function nonnegativeLimit(name, value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${name} must be a nonnegative safe integer`);
}

/**
 * Inert, bounded partial tree observations from the shared tokenizer. Preview
 * nodes intentionally use a different discriminant from the compiler's AST.
 * Only finish() accepts the exact syntactically complete document as AST.
 */
export class IncrementalTreeParser {
  #tokenizer;
  #roots = [];
  #stack = [];
  #preview = Object.freeze([]);
  #limits;
  #nodes = 0;
  #bytes = 0;
  #tail = '';
  #failed = false;
  #result = null;

  constructor({ maxDocumentBytes = DEFAULT_BUFFER_BYTES, maxNodes = 5000, maxDepth = 64,
    maxBufferBytes, maxChunkBytes } = {}) {
    for (const [name, value] of Object.entries({ maxDocumentBytes, maxNodes, maxDepth })) nonnegativeLimit(name, value);
    if (maxDepth > 64) throw new RangeError('Incremental tree maxDepth cannot exceed 64');
    this.#limits = { maxDocumentBytes, maxNodes, maxDepth };
    this.#tokenizer = new IncrementalTokenizer({ maxBufferBytes, maxChunkBytes });
  }

  get preview() { return this.#preview; }

  #open() {
    if (this.#failed) throw new StreamParseError('Incremental tree parser failed; create a new parser', this.#bytes);
    if (this.#result) throw new StreamParseError('Incremental tree parser is closed', this.#bytes);
  }

  #invalidate() {
    this.#failed = true;
    this.#roots = [];
    this.#stack = [];
    this.#preview = Object.freeze([]);
    this.#tokenizer = null;
  }

  #append(node) {
    const parent = this.#stack.at(-1);
    (parent ? parent.children : this.#roots).push(node);
  }

  #accept(tokens) {
    if (!tokens.length) return;
    for (const token of tokens) {
      if (token.type === 'closeTag') {
        const closing = parseClosingTag(token.raw);
        const builder = this.#stack.pop();
        if (!builder || closing.name !== builder.name) throw new StreamParseError('Mismatched closing tag in partial tree', token.span.start.offset);
        this.#append(componentPreview(builder, builder.children, token.span.end, true, token.span));
        continue;
      }
      if (++this.#nodes > this.#limits.maxNodes) throw new StreamParseError('Maximum document node count exceeded', token.span.start.offset);
      if (token.type === 'openTag' || token.type === 'selfClosingTag') {
        if (this.#stack.length > this.#limits.maxDepth) throw new StreamParseError('Maximum parse depth exceeded', token.span.start.offset);
        const tag = parseOpeningTag(token.raw);
        if (tag.name !== token.name || tag.selfClosing !== (token.type === 'selfClosingTag')) {
          throw new StreamParseError('Opening tag differs from lexical token', token.span.start.offset);
        }
        const builder = { name: tag.name, props: previewProps(tag.props, token.span.start),
          selfClosing: tag.selfClosing, openingSpan: token.span, children: [] };
        if (tag.selfClosing) this.#append(componentPreview(builder, builder.children, token.span.end, true));
        else this.#stack.push(builder);
        continue;
      }
      const parsed = parseDocument(token.raw);
      const [node] = parsed.nodes;
      const expected = token.type === 'text' ? 'Text' : 'Expression';
      if (parsed.status !== 'complete' || parsed.nodes.length !== 1 || node.type !== expected) {
        throw new StreamParseError('Invalid data token in partial tree', token.span.start.offset);
      }
      this.#append(Object.freeze(node.type === 'Text'
        ? { kind: 'text', value: node.value, span: token.span }
        : { kind: 'expression', source: node.source, span: token.span }));
    }

    // Reuse closed subtrees. Only the open ancestor path and the arrays
    // referencing it are copied; a previous preview cannot be mutated.
    let pending = null;
    const end = tokens.at(-1).span.end;
    for (let index = this.#stack.length - 1; index >= 0; index--) {
      const builder = this.#stack[index];
      const children = pending ? [...builder.children, pending] : [...builder.children];
      pending = componentPreview(builder, children, end, false);
    }
    this.#preview = Object.freeze(pending ? [...this.#roots, pending] : [...this.#roots]);
  }

  push(chunk) {
    this.#open();
    try {
      if (typeof chunk !== 'string') throw new TypeError('stream chunks must be strings');
      if (chunk.length > this.#limits.maxDocumentBytes) throw new StreamParseError('Maximum document size exceeded', this.#bytes);
      const nextBytes = this.#bytes + encoder.encode(chunk).length - (joinsSurrogatePair(this.#tail, chunk) ? 2 : 0);
      if (nextBytes > this.#limits.maxDocumentBytes) throw new StreamParseError('Maximum document size exceeded', nextBytes);
      const result = this.#tokenizer.push(chunk);
      this.#accept(result.tokens);
      this.#bytes = nextBytes;
      if (chunk.length) this.#tail = chunk.at(-1);
      return { preview: this.#preview, pending: result.pending, bufferedBytes: result.bufferedBytes };
    } catch (error) {
      this.#invalidate();
      throw error;
    }
  }

  finish() {
    if (this.#result) return this.#result;
    this.#open();
    try {
      const result = this.#tokenizer.finish();
      this.#accept(result.tokens);
      if (this.#stack.length) throw new StreamParseError('Stream ended with incomplete preview components', this.#bytes);
      this.#result = Object.freeze({ status: 'complete', nodes: Object.freeze(this.#roots.map(completedAST)) });
      return this.#result;
    } catch (error) {
      this.#invalidate();
      throw error;
    }
  }
}

/** End-to-end provider -> incremental parser -> compiler -> runtime stream session. */
export async function runUIStream({ source, provider, messages = [], components, actions = [], resources = [], runtime, signal, onUpdate, maxChunks = 10000, maxBufferBytes = DEFAULT_BUFFER_BYTES, maxChunkBytes, maxDocumentBytes = DEFAULT_BUFFER_BYTES }) {
  if (!runtime?.apply || (source == null && !provider?.stream)) throw new TypeError('source or provider and runtime are required');
  if (source != null && provider != null) throw new TypeError('Specify either source or provider, not both');
  throwIfAborted(signal);
  positiveLimit('maxChunks', maxChunks);
  const parser = new IncrementalParser({ maxBufferBytes, maxChunkBytes, maxDocumentBytes });
  if (!Array.isArray(resources)) throw new TypeError('resources must be an array of opaque ids');
  const grantedResources = [...resources];
  const input = typeof source === 'function' ? source({ signal }) : source ?? provider.stream({ messages, signal });
  let instructions = []; let updates = 0;
  const publish = async nodes => {
    if (!nodes.length) return;
    const compiled = compileNodes(nodes, { components, actions, resources: grantedResources });
    instructions = [...instructions, ...compiled.instructions];
    const tree = runtime.apply(instructions);
    updates++;
    await onUpdate?.({ instructions, tree, update: updates });
  };
  const stats = await consumeStream(input, {
    signal, maxChunks,
    onChunk: async chunk => { const parsed = parser.push(chunk); await publish(parsed.nodes); },
  });
  throwIfAborted(signal);
  const final = parser.finish(); await publish(final.nodes);
  throwIfAborted(signal);
  return { instructions, tree: runtime.tree, updates, chunks: stats.chunks };
}

/**
 * Opt-in nested progressive mode: publish inert preview trees while parsing,
 * then compile and commit the real interactive document exactly once at EOF.
 * Previously accepted preview observations are not runtime instructions.
 */
export async function runProgressiveUIStream({ source, provider, messages = [], components, actions = [], resources = [],
  runtime, signal, onPreview, maxChunks = 10000, maxDocumentBytes, maxNodes, maxDepth, maxBufferBytes, maxChunkBytes, limits }) {
  if (!runtime?.apply || (source == null && !provider?.stream)) throw new TypeError('source or provider and runtime are required');
  if (source != null && provider != null) throw new TypeError('Specify either source or provider, not both');
  throwIfAborted(signal);
  positiveLimit('maxChunks', maxChunks);
  // Host compile parse limits must remain effective even though the source is
  // parsed incrementally and the final compile consumes a validated AST.
  for (const name of ['maxInputBytes', 'maxParseNodes', 'maxParseDepth', 'maxNodes', 'maxDepth', 'maxExpressionLength', 'maxProps']) {
    if (limits?.[name] != null) nonnegativeLimit(name, limits[name]);
  }
  for (const [name, value] of Object.entries({ maxDocumentBytes, maxNodes, maxDepth })) {
    if (value !== undefined) nonnegativeLimit(name, value);
  }
  const parser = new IncrementalTreeParser({
    maxDocumentBytes: Math.min(maxDocumentBytes ?? DEFAULT_BUFFER_BYTES, limits?.maxInputBytes ?? Infinity),
    maxNodes: Math.min(maxNodes ?? 5000, limits?.maxParseNodes ?? Infinity, limits?.maxNodes ?? Infinity),
    maxDepth: Math.min(maxDepth ?? 64, limits?.maxParseDepth ?? Infinity, limits?.maxDepth ?? Infinity),
    maxBufferBytes, maxChunkBytes,
  });
  if (!Array.isArray(resources)) throw new TypeError('resources must be an array of opaque ids');
  const grantedResources = [...resources];
  const input = typeof source === 'function' ? source({ signal }) : source ?? provider.stream({ messages, signal });
  let last = parser.preview, previews = 0;
  const stats = await consumeStream(input, {
    signal, maxChunks,
    onChunk: async chunk => {
      const update = parser.push(chunk);
      if (update.preview === last) return;
      last = update.preview;
      previews++;
      throwIfAborted(signal);
      await onPreview?.(update);
    },
  });
  throwIfAborted(signal);
  const final = parser.finish();
  const compiled = compileNodes(final.nodes, { components, actions, resources: grantedResources, limits });
  throwIfAborted(signal);
  const tree = runtime.apply(compiled.instructions);
  throwIfAborted(signal);
  return { instructions: compiled.instructions, tree, previews, chunks: stats.chunks };
}

/** Pull an AsyncIterable with bounded in-flight work and abort support. */
export async function consumeStream(source, { signal, onChunk, maxChunks = 10000 } = {}) {
  if (!source?.[Symbol.asyncIterator]) throw new TypeError('source must be an AsyncIterable');
  positiveLimit('maxChunks', maxChunks);
  throwIfAborted(signal);
  const iterator = source[Symbol.asyncIterator]();
  let finished = false;
  let abortListener;
  const abortPromise = signal && new Promise((_, reject) => {
    abortListener = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', abortListener, { once: true });
  });
  let count = 0;
  try {
    while (true) {
      throwIfAborted(signal);
      const pull = Promise.resolve().then(() => {
        throwIfAborted(signal);
        return iterator.next();
      });
      const { value, done } = abortPromise ? await Promise.race([pull, abortPromise]) : await pull;
      throwIfAborted(signal);
      if (done) break;
      if (++count > maxChunks) throw new StreamParseError('Maximum stream chunk count exceeded', count);
      if (onChunk) {
        const handling = Promise.resolve().then(() => {
          throwIfAborted(signal);
          return onChunk(value, count);
        });
        if (abortPromise) await Promise.race([handling, abortPromise]);
        else await handling;
      }
      throwIfAborted(signal);
    }
    finished = true;
    throwIfAborted(signal);
    return { chunks: count };
  } finally {
    if (abortListener) signal.removeEventListener('abort', abortListener);
    if (!finished && typeof iterator.return === 'function') {
      // Do not await a possibly blocked generator return during cancellation.
      try { Promise.resolve(iterator.return()).catch(() => {}); } catch { /* best-effort cleanup */ }
    }
  }
}

function throwIfAborted(signal) {
  if (!signal?.aborted) return;
  // Normalize abort reasons to a consistent contract for host cancellation.
  if (signal.reason?.name === 'AbortError') throw signal.reason;
  throw new DOMException('Aborted', 'AbortError');
}
