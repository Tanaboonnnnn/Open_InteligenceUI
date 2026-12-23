import { parseDocument } from '@open-inteligenceui/parser';
import { compileNodes } from '@open-inteligenceui/compiler';

export class StreamParseError extends Error {
  constructor(message, offset) { super(message); this.name = 'StreamParseError'; this.offset = offset; }
}

/** Find complete top-level JSX elements without parsing or evaluating their expressions. */
function findCompleteElementEnd(source) {
  if (!source.startsWith('<')) return -1;
  let i = 0; const stack = [];
  while (i < source.length) {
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
      const nextTag = this.buffer.indexOf('<');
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
  const stats = await consumeStream(source ?? provider.stream({ messages, signal }), {
    signal, maxChunks,
    onChunk: async chunk => { const parsed = parser.push(chunk); await publish(parsed.nodes); },
  });
  const final = parser.finish(); await publish(final.nodes);
  return { instructions, tree: runtime.tree, updates, chunks: stats.chunks };
}

/** Pull an AsyncIterable with bounded in-flight work and abort support. */
export async function consumeStream(source, { signal, onChunk, maxChunks = 10000 } = {}) {
  if (!source?.[Symbol.asyncIterator]) throw new TypeError('source must be an AsyncIterable');
  let count = 0;
  for await (const chunk of source) {
    if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    if (++count > maxChunks) throw new StreamParseError('Maximum stream chunk count exceeded', count);
    await onChunk?.(chunk, count);
  }
  return { chunks: count };
}
