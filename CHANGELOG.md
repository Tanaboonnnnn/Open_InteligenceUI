# Changelog

All notable changes will be documented here.

## Unreleased

- Added effect-scoped React host resource resolution, stale result masking and scoped render error boundaries with retry on host input/reset changes.
- Added nested tree, patch, preview, streaming and server-rendering workload benchmarks; expanded the real-browser fixture for resource cancellation and host component failures.

- Added draft versioned source compilation and structured region replace/patch/remove events, strict sequencing, owner-scoped React stream bindings and diagnostics.
- Added incremental lexical tokens with absolute UTF-16 positions, immutable nested tree previews, and opt-in progressive React rendering that uses inert escaped text/layout until final source validation.
- Added opt-in opaque host resource grants and a bounded resolver; no built-in URL or model client.
- Hardened expression limits, action JSON data, renderer expression normalization and cumulative stream budgets; reserved model props cannot expose raw HTML sinks or React event/ref control.
- Added a separate Chromium integration workflow covering state retention, cancellation, nested preview, desktop/mobile and CSP. Browser results and stable security review remain required.

- Reconciled base and owner-scoped documents separately to prevent state leakage and incorrect disposals when sibling regions reuse keys or unkeyed parent shapes.
- Made patch/remove update authoritative region inputs; added explicitly owner-scoped state, patch and remove APIs.
- Defined per-document runtime node/depth/key limits as an explicit SSR-compatible ownership contract. Hosts bound mounted document counts.
- Added restart-safe React source factories and early/prompt abort handling; exercised real React client StrictMode, SSR hydration and regression tests.
- Removed bundled OpenAI-compatible, Anthropic, Gemini, and Ollama network adapters and credential handling; host applications now supply text or AsyncIterable streams directly. The optional provider package contains offline fixtures only.
- Added pre-render runtime policy validation, immutable compiled snapshots, error fallback, and separately owned React document regions to prevent sibling state clobbering.
- Preserved finite numeric action values and added runtime region regression tests and a deterministic React hook lifecycle harness.
- Added unambiguous public expression AST type aliases, isolated no-React consumer smoke test, and release SHA/version/archive integrity manifest with tag conflict checks.
- Fixed runtime region-patch disposal side effects on failed validation.
- Stabilized default React streaming dependencies to avoid needless effect restarts.
- Added regression tests and a documented internal security review; independent review remains outstanding.

- Renamed the project display identity to Open_InteligenceUI to match the GitHub repository, with portable lowercase npm package scope @open-inteligenceui/*.
- Added npm workspaces and eight independently packable ESM libraries with public exports and type declarations. The headless Core has no React or AI provider dependency.
- Added the high-level React OpenUI source component, separate from the example Playground application.
- Added public-import TypeScript tests and an external tarball consumer smoke test to verify installation in a separate app without model API credentials.

- Established Phase 0 architecture, protocol direction, threat model, and development roadmap.
- Selected constrained JSX syntax with AST interpretation; arbitrary JavaScript execution is excluded from the initial security model.
- Added a dependency-free initial JSX-like parser, AST declarations, and six passing parser tests; streaming parser remains pending.
- Added a restricted expression parser/interpreter with host-data property safety checks and seven passing compiler expression tests.
- Added initial component-registry compiler, property/action allowlist validation, and serializable runtime instructions; full schemas and streaming compilation remain pending.
- Added initial runtime reconciliation, keyed state preservation, host-granted action dispatch, and resource-limit checks; region-level streaming patches remain pending.
- Added an initial React renderer adapter with explicit host component mapping, safe text rendering, expression evaluation, and action bridging; standalone playground remains pending.
- Added renderer-side object sanitization to prevent getter execution during object-expression rendering and covered it with a regression test.
- Added a no-API end-to-end example and integration test for the complete parser/compiler/runtime/React path.
- Added incremental JSX fragment parsing and provider-to-runtime streaming orchestration with cancellation, sequential backpressure, and finite buffer/chunk limits.
- Added deterministic mock, OpenAI-compatible, Anthropic, and Gemini SSE provider adapters with mocked contract tests.
- Connected streaming provider chunks to AST fragment compilation and runtime updates; current implementation emits completed top-level JSX nodes, not partial children inside an open component.
- Added parser/compiler/runtime input limits, deterministic malformed-input fuzz smoke tests, and action payload sanitization against getters, cycles, and prototype-related data.
- Added a reproducible Node microbenchmark for parser, compiler, and runtime apply at 10/100/1000 nodes.
- Added an accessible React primitive component package with semantic layout, text, action, table, and SVG sparkline components.
- Added Vite playground, getting-started/API documentation, CI matrix, draft source-release workflow, and a stable-release checklist.
- Added a local Ollama NDJSON streaming adapter for loopback model servers.
- Optimized parser source-position lookup with precomputed line starts and binary search after profiling; local 1,000-node parse median fell from roughly 89 ms to 3.3 ms across successive runs.
- Added typed component property schemas with required, enum, range, and string-length validation.
- Added keyed runtime region patch/removal APIs and host-owned subtree disposal callbacks.
- Added optional React provider, stream component, and runtime hook bindings for connecting async provider output to React updates.
- Added restrictive playground CSP and static regression checks against dynamic code execution and raw HTML injection sinks.
