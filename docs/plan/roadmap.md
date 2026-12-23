# Development Roadmap

## Phase 0 — Research and Design

- [x] Inspect target workspace and GitHub repository.
- [x] Review public Intelligent UI engineering article.
- [x] Record documented facts versus unknown implementation details.
- [x] Approve JSX-like syntax, React first, MIT, framework + playground.
- [x] Write architecture, protocol draft, and threat model.
- [x] Review Phase 0 documents and freeze initial design decisions.

## Phase 1 — Protocol and Parser

- [x] Document the implemented draft document grammar and add a strict, optional versioned document envelope in the headless core.
- [ ] Freeze grammar and define versioned streaming transport envelopes/compatibility policy.
- [ ] Implement tokenizer with source positions.
- [x] Implement initial JSX-like recursive parser with source spans and pending-input detection (whole-document only).
- [x] Define initial typed AST declarations.
- [x] Add parser tests for nesting, expressions-as-data, incomplete input, mismatched tags, duplicate props, and unsupported elements.
- [ ] Implement true incremental token ingestion and partial AST updates without reparsing the entire document.
- [ ] Add malformed-input fuzzing and arbitrary chunk-boundary tests.

## Phase 2 — Compiler and Validator

- [x] Validate component registry and initial property-name/required-property allowlists.
- [x] Implement initial restricted expression grammar and interpreter (literals, safe identifiers/member reads, arithmetic, comparisons, logic, conditionals).
- [x] Reject calls, computed access, globals, prototype traversal, non-plain objects, and accessor properties in expression data.
- [x] Reject forbidden JavaScript constructs and prototype access through the restricted expression parser.
- [x] Produce initial serializable runtime instructions.
- [x] Add typed property schemas with required, enum, min/max, and string-length validation (static expressions are type-checked when their AST is a literal).
- [ ] Add resource validation and instruction protocol versioning.
- [x] Add expression parser/evaluator tests and adversarial cases.

## Phase 3 — Runtime

- [x] Implement initial keyed identity and state slots with state preservation on same-key updates.
- [x] Implement host-granted named action dispatch with payload-size validation.
- [x] Implement initial whole-tree reconciliation for compiled instruction updates.
- [x] Add node-count, depth, duplicate-key, and action payload limits.
- [x] Implement explicit keyed-region `patch`/`remove` operations and synchronous `onDispose` cleanup for keyed subtrees.
- [ ] Connect region patches to streaming transport and add renderer error boundaries/asynchronous resource lifecycle.

## Phase 4 — React Renderer and Playground

- [x] Implement initial React renderer adapter over validated instructions.
- [x] Add optional React `OpenUIProvider`, `OpenUIStream`, and `useOpenUIRuntime` bindings over the provider-to-runtime streaming pipeline.
- [x] Define a renderer-neutral adapter interface with render and optional dispose lifecycle.
- [x] Implement initial semantic accessible primitive component registry and matching schemas.
- [x] Add React SSR tests for escaped text, host component registry, expression rendering, and action dispatch.
- [x] Add an end-to-end local fixture covering parse → compile → runtime → React without an external model API.
- [x] Build standalone Vite playground with deterministic fixtures and host-controlled actions.
- [ ] Add mobile and desktop responsive E2E tests.

## Phase 5 — Streaming

- [x] Add an incremental JSX fragment parser that emits completed top-level elements and retains only the unfinished suffix.
- [x] Connect provider AsyncIterable output to parser, compiler, and runtime updates.
- [x] Implement abort support, sequential consumption (backpressure), chunk-count and buffer limits.
- [x] Verify state preservation through runtime reconciliation on subsequent updates.
- [x] Add draft host-decoded versioned region edit events with sequence checks, bounded inputs, and same-owner stream exclusion.
- [ ] Connect region events to React/browser streams; verify real-browser isolation and lifecycle.

## Phase 6 — Security Hardening

- [x] Add adversarial parser corpus and deterministic malformed-input fuzz smoke tests.
- [x] Test action authorization and reject accessor/cyclic/custom-prototype/prototype-key payloads without invoking getters.
- [x] Test input, nesting, AST node, compiler expression/prop/node, runtime tree, and action payload limits.
- [x] Add static checks for dynamic-code/HTML injection sinks and a restrictive playground Content Security Policy.
- [x] Add dependency vulnerability scanning (`npm audit --audit-level=high`) to CI.
- [ ] Add browser CSP enforcement tests, independent security review, and complete threat-model verification.

## Phase 7 — Provider Integrations

- [x] Define provider-neutral AsyncIterable text stream interface.
- [x] Implement deterministic mock/replay provider.
- [x] Remove direct model HTTP adapters; accept host-supplied AsyncIterable text streams without credentials.
- [ ] Verify host stream integration in real browser applications.

## Phase 8 — Performance

- [x] Add reproducible parser/compiler/runtime microbenchmark for 10/100/1000 component nodes.
- [x] Profile and optimize repeated source-position calculations using precomputed line starts and binary search.
- [ ] Benchmark Markdown, deep trees, rapid streaming updates, and browser rendering.
- [x] Optimize one measured parser bottleneck and record the before/after observation.

## Phase 9 — Release

- [x] Add getting-started guide, API overview, protocol/security/architecture docs, and component package documentation.
- [x] Verify npm dependency audit (zero advisories at the latest local run) and use MIT license.
- [x] Add CI workflow for Node 20/22/24, tests, playground build, and benchmark job.
- [x] Add manually dispatched draft source release workflow with SHA-256 checksum.
- [x] Structure the code as independently named npm workspace packages under the Open_InteligenceUI repository identity.
- [x] Verify eight package tarballs, public TypeScript API, and a clean external consumer installation without publishing to npm.
- [ ] Complete release checklist, stable API exports, package publishing, and security review.
- [ ] Meet stable acceptance criteria with evidence.

## Stable acceptance criteria

The first stable release requires an end-to-end model-output-to-React path, partial streaming, preserved user state, host-mediated actions/resources, adversarial security tests, reproducible performance reports, mock-provider operation without paid APIs, and documentation sufficient for an independent integration.
