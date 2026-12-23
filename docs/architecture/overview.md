# Architecture Overview

## 1. Project boundary

OpenUI Runtime is an independent implementation inspired by public engineering descriptions of model-authored interfaces. Public material documents a response format combining Markdown, JavaScript, and JSX-like syntax; a server-side compiler that emits progressively usable programs; a client runtime for state and reconciliation; sandbox isolation and a limited action API; and platform-native renderers. It does not publish the complete grammar, compiler, runtime source, sandbox internals, protocol wire format, or implementation algorithms. Those details are not assumed here.

## 2. Approved product decisions

- Syntax direction: JSX-like authoring with a constrained JavaScript expression subset.
- Renderer: React first.
- License: MIT.
- Scope: reusable framework and a standalone web playground/application.

## 3. Recommended architecture

`model/provider -> transport stream -> tokenizer/parser -> typed AST -> validator/compiler -> runtime instruction tree -> renderer adapter -> React renderer`

Cross-cutting services: component registry, resource resolver, capability-gated host bridge, diagnostics, cancellation, and runtime limits.

### Protocol

The protocol accepts Markdown/text mixed with JSX-like components. JSX attributes may contain JSON-compatible literals and a restricted expression grammar. Event attributes refer to named actions rather than arbitrary callbacks. The protocol is versioned independently of package versions.

### Parser and AST

An incremental tokenizer/parser tracks source spans and incomplete constructs. It emits immutable typed nodes and diagnostics. Incomplete input remains pending until enough syntax is available; recovery must not silently reinterpret malformed or unsafe syntax as executable behavior.

### Compiler

Compilation validates syntax, node depth, component names, props, expression nodes, event/action names, and resource declarations. It produces a serializable instruction tree. No generated JavaScript is emitted or evaluated in the initial implementation.

### Runtime

The runtime owns stable node identity, state slots, event dispatch, resource lifecycle, and patch application. A patch updates only affected regions. Existing state is retained when stable keys and component identity match.

Each mounted document has an independently reconciled, owner-scoped tree. The public aggregate `runtime.tree` is a view, **not** the input to a global reconciliation pass. Duplicate keys across different regions are valid; key-only operations fail when ambiguous. Runtime node and depth limits apply per document (including SSR); the host is responsible for limiting its number of mounted documents.

### Renderer adapter

The core runtime defines a renderer-neutral `RendererAdapter` contract (`render(instructions)` plus optional `dispose()`). React is the first adapter. Other renderers are future work and are not claimed as supported.

### Host services

The host explicitly supplies permitted actions and resource resolvers. The runtime receives opaque capability handles, not ambient application objects. Every request is validated on the host side.

## 4. JSX security decision

The approved `jsx` choice is implemented as a syntax and authoring model, not as permission to execute arbitrary JavaScript. Expressions are parsed into an AST and evaluated by a small interpreter with an allowlisted grammar. Initial exclusions include function literals, arrow functions, assignments, loops, imports, `new`, prototype access, computed property access, arbitrary calls, and global identifiers. Interactions use named action identifiers and runtime-owned state primitives.

If future requirements demand full JavaScript, it must be a separately reviewed opt-in execution backend with a documented threat model and stronger isolation. It must not silently replace the safe default.

## 5. Proposed package boundaries

- `protocol`: grammar, versions, wire types.
- `parser`: tokenizer, incremental parser, source locations.
- `ast`: typed immutable syntax tree.
- `compiler`: validation and runtime instruction generation.
- `runtime`: state, identity, patching, events, resource lifecycle.
- `react`: React adapter and provider/stream components.
- `components`: accessible primitive components and registry.
- `streaming`: transport adapters, buffering, cancellation, backpressure.
- `resources`: host-mediated resource contracts and cache policy.
- `providers`: optional offline mock fixtures; core has no provider dependency or model transport.
- `playground`: standalone developer application and local fixtures.

## 6. Data flow and trust boundaries

1. Host-supplied UI text or streamed chunks are untrusted and size-limited.
2. Parser output is untrusted syntax and must pass validation.
3. Compiler output is trusted only after validation and remains data, not source code.
4. Runtime events are checked against the registered component/action contract.
5. Host actions and resource requests cross a permission-checked bridge.
6. Renderer receives validated component descriptions and cannot invoke host capabilities directly.

## 7. Non-goals for the first stable release

- Compatibility with OpenAI's private protocol or implementation.
- Arbitrary JavaScript execution by default.
- Native mobile renderer.
- Server-side image search or arbitrary model-directed network access.
- A general-purpose agent execution environment.
- Claims of sandbox escape-proof isolation before independent review.
