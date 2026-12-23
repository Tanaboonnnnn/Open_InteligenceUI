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
