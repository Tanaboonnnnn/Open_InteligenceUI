# Streaming package

`IncrementalParser` emits complete top-level JSX elements as soon as their closing tag arrives, retaining only the unfinished suffix. `runUIStream` connects a provider's `AsyncIterable<string>` to the incremental parser, compiler, and runtime. Consumption is sequential: each update is awaited before the next provider chunk is pulled, providing backpressure. Abort signals, maximum chunk counts, and pending-buffer limits are supported.

## Current scope and limitations

- JSX fragment boundary detection is incremental; each completed fragment is parsed as a unit.
- This is not a general Markdown/MDX parser. Plain text is flushed when a following component boundary arrives or at stream completion.
- A component is emitted only after its closing tag is complete; progressive rendering inside a still-open component is not yet implemented.
- Region-level patches, multiplexed concurrent sessions, and browser ReadableStream adapters remain future work.
- The current buffer limit is measured in UTF-8 bytes for the unfinished suffix.
