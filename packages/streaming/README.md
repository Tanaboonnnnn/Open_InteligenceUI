# Streaming package

`IncrementalParser` emits complete top-level JSX elements as soon as their closing tag arrives, retaining only the unfinished suffix. `runUIStream` connects a provider's `AsyncIterable<string>` to the incremental parser, compiler, and runtime. Consumption is sequential: each update is awaited before the next provider chunk is pulled, providing backpressure. Abort signals, maximum chunk counts, and pending-buffer limits are supported.

## Current scope and limitations

- The framer keeps its cursor, lexical state, and tag stack across pushes rather than rescanning the received prefix. Each completed fragment is still parsed as a unit; nested partial AST updates are not implemented. UTF-8 pending-byte accounting handles surrogate pairs split across chunks.
- This is not a general Markdown/MDX parser. Plain text is flushed when a following component boundary arrives or at stream completion.
- A component is emitted only after its closing tag is complete; progressive rendering inside a still-open component is not yet implemented.
- Region-level patches, multiplexed concurrent sessions, and browser ReadableStream adapters remain future work.
- `maxBufferBytes` (default 1 MiB) caps each complete top-level fragment and the unfinished suffix in UTF-8 bytes, not the sum of multiple valid fragments in a chunk.
- `maxChunkBytes` independently caps a single UTF-8 input chunk (default: the greater of 1 MiB or `maxBufferBytes`). Both limits must be positive safe integers. The caller should split larger transport chunks. An invalid push does not commit a partial fragment or change the retained suffix.
- A completed fragment is still subject to the document parser limits. These limits do not impose a total stream/document budget; `maxChunks` and runtime policy provide additional bounds.

To reproduce the single-code-unit stream microbenchmark, run `node benchmarks/stream-framing.js` from the repository root. It reports hardware, Node version, sample count, median and p95 without a timing-based pass/fail gate.

### Incremental lexical tokenizer

`IncrementalTokenizer` shares the existing stateful frame scanner and input
bounds, but emits lexically complete opening, closing and self-closing tags,
data expressions and text segments:

```js
import { IncrementalTokenizer } from '@open-inteligenceui/streaming';
const tokenizer = new IncrementalTokenizer();
tokenizer.push('<Card><Text>').tokens; // two openTag tokens
tokenizer.push('hi</Text>').tokens;     // text and closeTag, parent still open
tokenizer.push('</Card>').tokens;       // closeTag
tokenizer.finish();
```

Tokens contain the exact raw source and absolute UTF-16 start/end offsets with
one-based lines/columns. Tag tokens include complete attributes; attribute
expressions are not separate tokens. Text is emitted at a real delimiter or EOF,
never trimmed at transport boundaries. Rejected pushes commit no token or
position state. The same full document parser validates each completed frame.

**Tokens within an open frame are provisional lexical observations**, not a
validated AST or executable UI. A later malformed tag or incomplete EOF can
invalidate the frame; consumers must discard provisional previews on failure.
The tokenizer retains the bounded unfinished top-level frame; this is not yet
a progressive nested AST, renderer or action/resource execution API.

### Opt-in nested progressive mode

`IncrementalTreeParser` uses the same tokenizer and validates complete opening
and closing tags with the parser's real grammar, without synthesizing closures.
`push()` exposes an immutable `preview` tree with a distinct `kind`
discriminant, actual opening/closing spans and `complete` flags. Closed
subtrees are shared between snapshots; only the open path and its arrays are
rebuilt. Incomplete attribute/expression tokens are never materialized. A fatal
error invalidates and clears the parser's current preview; previous immutable
snapshots are historical observations only. Total document UTF-8 bytes, nodes
and depth have independent bounds (default 1 MiB, 5,000 nodes and depth 64).
`finish()` yields the real AST only after the exact document is complete.

For host-driven UI streaming, `runProgressiveUIStream` publishes inert partial
tree observations through `onPreview`, then compiles and applies the real
interactive document once at EOF. It never calls the runtime for a preview,
and never interprets expressions, resolves resources or dispatches actions
during preview. The host must clear its preview on failure/cancellation. This
is additive: the original `runUIStream` still publishes completed top-level
elements as they arrive. Both use host-owned sources, not a model API client.

For `runUIStream`, the default `maxDocumentBytes` is 1 MiB across all accepted
UTF-8 source chunks, independently of the per-frame and per-chunk caps. This
prevents a long sequence of small valid fragments from accumulating an
unbounded interactive document. Override the cap explicitly for a trusted
host use case; direct incremental tokenizer/parser users own their outputs and
may set a separate cumulative document cap.
