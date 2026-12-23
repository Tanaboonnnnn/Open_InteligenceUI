import { parseDocument } from '@open-inteligenceui/parser';
import { compileNodes } from '@open-inteligenceui/compiler';

export class StreamParseError extends Error {
  constructor(message, offset) { super(message); this.name = 'StreamParseError'; this.offset = offset; }
}

// Skip braced expression text exactly as the document parser does. No evaluation.
function findExpressionEnd(source, start) {
  let depth = 1, quote = null, escaped = false;
  for (let i = start + 1; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') quote = ch;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return i + 1;
  }
  return -1;
}

function findTopLevelTag(source) {
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '<') return i;
    if (source[i] === '{') {
      const end = findExpressionEnd(source, i);
      if (end < 0) return -1;
      i = end - 1;
    }
  }
  return -1;
}

/** Find complete top-level JSX elements without parsing or evaluating their expressions. */
function findCompleteElementEnd(source) {
  if (!source.startsWith('<')) return -1;
  let i = 0; const stack = [];
  while (i < source.length) {
    if (source[i] === '{') {
      const end = findExpressionEnd(source, i);
      if (end < 0) return -1;
      i = end; continue;
    }
    if (source[i] !== '<') { i++; continue; }
    if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4); if (end < 0) return -1; i = end + 3; continue;
    }
    let j = i + 1; let closing = false;
    if (source[j] === '/') { closing = true; j++; }
    if (!/[A-Za-z_$]/.test(source[j] ?? '')) { i++; continue; }
    const nameStart = j++;
    while (/[A-Za-z0-9_$:.-]/.test(source[j] ?? '') && j < source.length) j++;
    const name = source.slice(nameStart, j);
    let selfClosing = false; let foundEnd = false; let quote = null; let braceDepth = 0;
    for (; j < source.length; j++) {
      const ch = source[j];
      if (quote) {
        if (ch === '\\') j++;
        else if (ch === quote) quote = null;
        continue;
      }
      if (braceDepth > 0) {
        if (ch === '"' || ch === "'" || ch === '`') quote = ch;
        else if (ch === '{') braceDepth++;
        else if (ch === '}') braceDepth--;
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; continue; }
      if (ch === '{') { braceDepth = 1; continue; }
      if (ch === '>') { selfClosing = source[j - 1] === '/'; foundEnd = true; j++; break; }
    }
    if (!foundEnd) return -1;
    if (closing) {
      if (stack.pop() !== name) throw new StreamParseError(`Mismatched closing tag </${name}>`, i);
    } else if (!selfClosing) stack.push(name);
    i = j;
    if (stack.length === 0) return i;
  }
  return -1;
}

const DEFAULT_BUFFER_BYTES = 1024 * 1024;
const encoder = new TextEncoder();

function positiveLimit(name, value) {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`${name} must be a positive safe integer`);
}

function withinBytes(value, limit) {
  // UTF-8 never takes fewer bytes than UTF-16 code units. Avoid encoding
  // obviously oversized input before checking its exact byte length.
  return value.length <= limit && encoder.encode(value).length <= limit;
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
  }

  push(chunk) {
    if (this.closed) throw new StreamParseError('Parser is already closed', this.totalBytes);
    if (typeof chunk !== 'string') throw new TypeError('stream chunks must be strings');
    const chunkBytes = chunk.length <= this.maxChunkBytes ? encoder.encode(chunk).length : Infinity;
    if (chunkBytes > this.maxChunkBytes) throw new StreamParseError('Maximum input chunk size exceeded', this.totalBytes);
    const nextTotal = this.totalBytes + chunkBytes;
    // The combined input is bounded by the separate chunk and pending limits.
    // Check each frame, not their aggregate, so transport grouping does not
    // impose an extra limit on otherwise valid complete fragments.
    let pending = this.buffer + chunk;
    const nodes = [];
    while (pending.length) {
      const end = pending.startsWith('<')
        ? findCompleteElementEnd(pending)
        : findTopLevelTag(pending);
      if (end <= 0) break;
      const fragment = pending.slice(0, end);
      if (!withinBytes(fragment, this.maxBufferBytes)) throw new StreamParseError('Maximum pending buffer size exceeded', nextTotal);
      const parsed = parseDocument(fragment);
      if (parsed.status !== 'complete' || parsed.consumed !== fragment.length) throw new StreamParseError('Completed stream fragment did not parse cleanly', nextTotal - encoder.encode(pending.slice(end)).length);
      nodes.push(...parsed.nodes);
      pending = pending.slice(end);
    }
    const bufferedBytes = pending.length <= this.maxBufferBytes ? encoder.encode(pending).length : Infinity;
    if (bufferedBytes > this.maxBufferBytes) throw new StreamParseError('Maximum pending buffer size exceeded', nextTotal);
    // Commit only after the entire push is checked. Rejected chunks must not
    // enqueue fragments or corrupt the accepted suffix.
    this.buffer = pending;
    this.totalBytes = nextTotal;
    return { nodes, pending: pending.length > 0, bufferedBytes };
  }

  finish() {
    if (this.closed) return { nodes: [], pending: false };
    this.closed = true;
    if (!this.buffer.length) return { nodes: [], pending: false };
    const parsed = parseDocument(this.buffer);
    if (parsed.status === 'pending') throw new StreamParseError('Stream ended with an incomplete JSX element', this.totalBytes);
    this.buffer = '';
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
