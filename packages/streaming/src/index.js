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

/** Incremental JSX document parser. Retains only the unfinished top-level fragment. */
export class IncrementalParser {
  constructor({ maxBufferBytes = 1024 * 1024 } = {}) {
    this.buffer = '';
    this.maxBufferBytes = maxBufferBytes;
    this.closed = false;
    this.totalBytes = 0;
  }

  push(chunk) {
    if (this.closed) throw new StreamParseError('Parser is already closed', this.totalBytes);
    if (typeof chunk !== 'string') throw new TypeError('stream chunks must be strings');
    this.totalBytes += new TextEncoder().encode(chunk).length;
    this.buffer += chunk;
    if (new TextEncoder().encode(this.buffer).length > this.maxBufferBytes) throw new StreamParseError('Maximum pending buffer size exceeded', this.totalBytes);
    const nodes = [];
    if (!this.buffer.startsWith('<')) {
      const nextTag = findTopLevelTag(this.buffer);
      if (nextTag > 0) {
        const textFragment = this.buffer.slice(0, nextTag);
        const parsedText = parseDocument(textFragment);
        nodes.push(...parsedText.nodes);
        this.buffer = this.buffer.slice(nextTag);
      }
    }
    while (this.buffer.startsWith('<')) {
      const end = findCompleteElementEnd(this.buffer);
      if (end < 0) break;
      const fragment = this.buffer.slice(0, end);
      const parsed = parseDocument(fragment);
      if (parsed.status !== 'complete' || parsed.consumed !== fragment.length) throw new StreamParseError('Completed stream fragment did not parse cleanly', this.totalBytes - new TextEncoder().encode(this.buffer.slice(end)).length);
      nodes.push(...parsed.nodes);
      this.buffer = this.buffer.slice(end);
      this.buffer = this.buffer.replace(/^\s+/, '');
    }
    return { nodes, pending: this.buffer.length > 0, bufferedBytes: new TextEncoder().encode(this.buffer).length };
  }

  finish() {
    if (this.closed) return { nodes: [], pending: false };
    this.closed = true;
    if (!this.buffer.trim()) { this.buffer = ''; return { nodes: [], pending: false }; }
    const parsed = parseDocument(this.buffer);
    if (parsed.status === 'pending') throw new StreamParseError('Stream ended with an incomplete JSX element', this.totalBytes);
    this.buffer = '';
    return { nodes: parsed.nodes, pending: false };
  }
}

/** End-to-end provider -> incremental parser -> compiler -> runtime stream session. */
export async function runUIStream({ source, provider, messages = [], components, actions = [], runtime, signal, onUpdate, maxChunks = 10000, maxBufferBytes = 1024 * 1024 }) {
  if (!runtime?.apply || (source == null && !provider?.stream)) throw new TypeError('source or provider and runtime are required');
  if (source != null && provider != null) throw new TypeError('Specify either source or provider, not both');
  throwIfAborted(signal);
  const input = typeof source === 'function' ? source({ signal }) : source ?? provider.stream({ messages, signal });
  const parser = new IncrementalParser({ maxBufferBytes });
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
