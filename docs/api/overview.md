# API Overview (Draft)

These APIs are pre-1.0 and may change.

## Parser

- `parseDocument(source, { limits })` returns `{ status: 'complete', nodes, consumed }` or `{ status: 'pending', nodes: [], consumed: 0, pending }`.
- `ParseError` reports offset, line, and column.

## Compiler

- `compileDocument(source, { components, actions, limits })` parses and validates a source document.
- `compileNodes(nodes, options)` validates an AST fragment produced by the parser; used by the streaming pipeline.
- `parseExpression(source)` returns a restricted expression AST.
- `evaluateExpression(ast, data)` evaluates against host-supplied plain data objects.

## Runtime

- `new OpenUIRuntime({ actions, limits })` creates a host-owned runtime.
- `apply(instructions)` reconciles the instruction tree and preserves state for matching keyed components.
- `getState(key, slot, fallback)` and `setState(key, slot, value)` manage runtime state.
- `patch(key, replacement)` and `remove(key)` update or dispose a keyed region.
- `dispatch(action, input)` invokes only a host-registered action after payload validation.

## React adapter

- `createReactRenderer({ React, components, runtime, data })` creates a renderer for a host-owned component map.
- `render(instructions)` returns React elements.
- `createOpenUIReactBindings(React)` returns `OpenUIProvider`, `OpenUIStream`, and `useOpenUIRuntime` for host-managed provider streaming.

## Streaming

- `IncrementalParser.push(chunk)` emits completed top-level nodes and retains an unfinished suffix.
- `IncrementalParser.finish()` flushes final text or reports incomplete markup.
- `runUIStream(options)` connects a provider, parser, compiler, and runtime.
- `consumeStream(source, options)` sequentially consumes an AsyncIterable with cancellation and chunk limits.

## Providers

- `MockProvider` provides deterministic no-network fixtures.
- `createOpenAICompatibleProvider`, `createAnthropicProvider`, and `createGeminiProvider` provide text SSE adapters; `createOllamaProvider` supports local NDJSON streaming.

## Stability

No API is stable until the protocol, error codes, limits, state semantics, and streaming patch model are versioned and covered by compatibility tests.
