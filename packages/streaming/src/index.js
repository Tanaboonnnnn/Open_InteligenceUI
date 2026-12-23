import { parseDocument } from '@open-inteligenceui/parser';
import { compileNodes } from '@open-inteligenceui/compiler';

export class StreamParseError extends Error {
  constructor(message, offset) { super(message); this.name = 'StreamParseError'; this.offset = offset; }
}

// A framer only recognizes boundaries. The document parser remains the
// authority for syntax, expressions, component names and resource limits.
function newFrame(source) {
  return { cursor: 0, element: source[0] === '<', mode: 'data', stack: [],
    tagStart: 0, closing: false, nameStart: 0, name: '', quote: null,
    escaped: false, braceDepth: 0, returnMode: 'data' };
}

function isNameStart(ch) { return /[A-Za-z_$]/.test(ch); }
function isNameChar(ch) { return /[A-Za-z0-9_$:.-]/.test(ch); }

function beginExpression(frame, returnMode) {
  frame.mode = 'expression';
  frame.returnMode = returnMode;
  frame.braceDepth = 1;
  frame.quote = null;
  frame.escaped = false;
}

function scanFrame(source, frame) {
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
      else if (ch === '}' && --frame.braceDepth === 0) frame.mode = frame.returnMode;
    } else if (frame.mode === 'data') {
      if (ch === '<') {
        if (!frame.element) return i;
        frame.tagStart = i;
        frame.closing = false;
        frame.mode = 'tagStart';
      } else if (ch === '{') beginExpression(frame, 'data');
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
      } else if (ch === '{') beginExpression(frame, 'tag');
      else if (ch === '>') {
        if (frame.closing) {
          if (frame.stack.pop() !== frame.name) throw new StreamParseError(`Mismatched closing tag </${frame.name}>`, frame.tagStart);
        } else {
          // Match parseDocument's default maxDepth=64 (root depth zero).
          if (frame.stack.length > 64) throw new StreamParseError('Maximum parse depth 64 exceeded', frame.tagStart);
          if (source[i - 1] !== '/') frame.stack.push(frame.name);
        }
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

/** Incremental JSX document parser. Retains only the unfinished top-level fragment. */
export class IncrementalParser {
  constructor({ maxBufferBytes = DEFAULT_BUFFER_BYTES, maxChunkBytes } = {}) {
    positiveLimit('maxBufferBytes', maxBufferBytes);
    if (maxChunkBytes === undefined) maxChunkBytes = Math.max(DEFAULT_BUFFER_BYTES, maxBufferBytes);
    positiveLimit('maxChunkBytes', maxChunkBytes);
    this.buffer = '';
    this.maxChunkBytes = maxChunkBytes;
    this.maxBufferBytes = maxBufferBytes;
    this.closed = false;
    this.totalBytes = 0;
    this.bufferedBytes = 0;
    this.frame = null;
  }

  push(chunk) {
    if (this.closed) throw new StreamParseError('Parser is already closed', this.totalBytes);
    if (typeof chunk !== 'string') throw new TypeError('stream chunks must be strings');
    const chunkBytes = chunk.length <= this.maxChunkBytes ? encoder.encode(chunk).length : Infinity;
    if (chunkBytes > this.maxChunkBytes) throw new StreamParseError('Maximum input chunk size exceeded', this.totalBytes);
    // Encoding the two surrogate halves separately counts 3 + 3 bytes,
    // whereas their concatenated code point takes 4.
    const adjustment = joinsSurrogatePair(this.buffer, chunk) ? 2 : 0;
    const nextTotal = this.totalBytes + chunkBytes - adjustment;
    let bufferedBytes = this.bufferedBytes + chunkBytes - adjustment;
    let frame = this.frame && { ...this.frame, stack: [...this.frame.stack] };
    // The combined input is bounded by the separate chunk and pending limits.
    // Check each frame, not their aggregate, so transport grouping does not
    // impose an extra limit on otherwise valid complete fragments.
    let pending = this.buffer + chunk;
    const nodes = [];
    while (pending.length) {
      frame ??= newFrame(pending);
      const end = scanFrame(pending, frame);
      if (end <= 0) break;
      const fragment = pending.slice(0, end);
      const fragmentBytes = fragment.length <= this.maxBufferBytes ? encoder.encode(fragment).length : Infinity;
      if (fragmentBytes > this.maxBufferBytes) throw new StreamParseError('Maximum pending buffer size exceeded', nextTotal);
      bufferedBytes -= fragmentBytes;
      const parsed = parseDocument(fragment);
      if (parsed.status !== 'complete' || parsed.consumed !== fragment.length) throw new StreamParseError('Completed stream fragment did not parse cleanly', nextTotal - encoder.encode(pending.slice(end)).length);
      nodes.push(...parsed.nodes);
      pending = pending.slice(end);
      frame = null;
    }
    if (bufferedBytes > this.maxBufferBytes) throw new StreamParseError('Maximum pending buffer size exceeded', nextTotal);
    // Commit only after the entire push is checked. Rejected chunks must not
    // enqueue fragments or corrupt the accepted suffix.
    this.buffer = pending;
    this.totalBytes = nextTotal;
    this.bufferedBytes = bufferedBytes;
    this.frame = frame;
    return { nodes, pending: pending.length > 0, bufferedBytes };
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

/** End-to-end provider -> incremental parser -> compiler -> runtime stream session. */
export async function runUIStream({ source, provider, messages = [], components, actions = [], runtime, signal, onUpdate, maxChunks = 10000, maxBufferBytes = DEFAULT_BUFFER_BYTES, maxChunkBytes }) {
  if (!runtime?.apply || (source == null && !provider?.stream)) throw new TypeError('source or provider and runtime are required');
  if (source != null && provider != null) throw new TypeError('Specify either source or provider, not both');
  throwIfAborted(signal);
  positiveLimit('maxChunks', maxChunks);
  const parser = new IncrementalParser({ maxBufferBytes, maxChunkBytes });
  const input = typeof source === 'function' ? source({ signal }) : source ?? provider.stream({ messages, signal });
  let instructions = []; let updates = 0;
  const publish = async nodes => {
    if (!nodes.length) return;
    const compiled = compileNodes(nodes, { components, actions });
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
