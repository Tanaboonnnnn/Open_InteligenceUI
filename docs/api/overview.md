# API Overview (Draft)

These APIs are pre-1.0 and may change.

## Parser

- `parseDocument(source, { limits })` returns `{ status: 'complete', nodes, consumed }` or `{ status: 'pending', nodes: [], consumed: 0, pending }`.
- `ParseError` reports offset, line, and column.

## Compiler

- `compileDocument(source, { components, actions, resources, limits })` parses and validates a source document.
- `compileNodes(nodes, options)` validates an AST fragment produced by the parser; used by the streaming pipeline.
- `parseExpression(source)` returns a restricted expression AST.
- `evaluateExpression(ast, data)` evaluates against host-supplied plain data objects.

## Runtime

- `new OpenUIRuntime({ actions, limits })` creates a host-owned runtime.
- `apply(instructions)` reconciles the base document without resetting independently mounted regions.
- `validateRegion(owner, instructions)` checks one document without mutating state. `applyRegion` and `clearRegion` manage separately owned trees.
- `maxNodes`, `maxDepth`, and sibling-key uniqueness apply **per document**, including during SSR. Hosts must bound the number of mounted documents themselves; there is no implicit aggregate node limit.
- `getState(key, slot, fallback)` and `setState(key, slot, value)` manage runtime state.
- Unscoped `getState`, `setState`, `patch`, and `remove` reject keys appearing in multiple documents.
- `getRegionState(owner, key, slot, fallback)`, `setRegionState`, `patchRegion`, and `removeRegion` select an explicit owner; patches and removals persist after unrelated updates.
- `dispatch(action, input)` invokes only a host-registered action after payload validation.

## React adapter

- `createReactRenderer({ React, components, runtime, data, maxRenderBytes, maxRenderDepth })` creates a renderer for a host-owned component map.
- `render(instructions)` returns React elements.
- `createOpenUIReactBindings(React)` returns `OpenUIProvider`, `OpenUI`, `OpenUIStream`, `OpenUIRegionStream`, `OpenUIProgressiveStream`, and `useOpenUIRuntime` for host-managed provider streaming.
- `OpenUIStream` accepts a source factory `({ signal }) => AsyncIterable<string>` and creates a fresh stream per React effect subscription, including StrictMode replay. A reusable iterable object also works; a one-shot generator object passed directly is rejected before consumption.

## Streaming

- `IncrementalParser.push(chunk)` emits completed top-level nodes and retains an unfinished suffix.
- `IncrementalParser.finish()` flushes final text or reports incomplete markup.
- `runUIStream({ source, runtime, components })` accepts a host-supplied `AsyncIterable<string>` or factory, connects the parser, compiler, and runtime. A one-shot iterator is valid for an explicit single `runUIStream` call. Legacy `provider.stream(...)` inputs remain supported for offline fixtures; no model connection is bundled.
- Cancellation checks an already-aborted signal before any pulls and rejects stalled pulls promptly, requesting iterator cleanup on interruption.
- `consumeStream(source, options)` sequentially consumes an AsyncIterable with cancellation and chunk limits.

## Additive draft protocol and nested preview

- `PROTOCOL_VERSION`, `validateProtocolVersion`, `parseDocumentEnvelope`,
  and `compileDocumentEnvelope` validate versioned source envelopes.
  Compiled output is not an untrusted runtime-input format.
- `validateRegionEvent` / `runRegionStream` consume complete decoded region
  events with explicit host ownership, strict sequence and bounded payloads.
- `IncrementalTokenizer` provides lexical tokens and absolute UTF-16 spans.
  `IncrementalTreeParser` yields an inert, immutable nested preview distinct
  from compiler AST, and accepts a real AST only at finish.
- `runProgressiveUIStream` publishes inert previews and commits a validated
  interactive document once at EOF. `OpenUIProgressiveStream` renders a safe
  default preview; custom host preview renderers remain trusted.
- `toDiagnostic(error)` emits a draft host-facing diagnostic without raw
  unknown-host information, stack or cause.

## Resource broker

An opt-in `type: "resource"` property accepts a host-granted literal opaque id.
`ResourceResolver` resolves an exact reference using only host-registered
handlers and enforces result size/depth, concurrency and timeout. No implicit
network or global cache is implemented. Trusted React components can use
`useOpenUIResource(resolver, reference)` for effect-scoped cancellation, stale
result masking and ready/error states. Use host-owned authorization and a
stable resolver per session.

## Providers

- `MockProvider` provides deterministic no-network fixtures.
- Model HTTP clients, API keys, and authentication are deliberately outside the SDK. An application can pass its own stream or a complete source string.
- Supply an AsyncIterable<string> as source to runUIStream or OpenUIStream. All model connections and credentials belong to the host application.

## Stability

No API is stable until the protocol, error codes, limits, state semantics, and streaming patch model are versioned and covered by compatibility tests.
