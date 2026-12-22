# Development Roadmap

## Phase 0 — Research and Design

- [x] Inspect target workspace and GitHub repository.
- [x] Review public Intelligent UI engineering article.
- [x] Record documented facts versus unknown implementation details.
- [x] Approve JSX-like syntax, React first, MIT, framework + playground.
- [x] Write architecture, protocol draft, and threat model.
- [x] Review Phase 0 documents and freeze initial design decisions.

## Phase 1 — Protocol and Parser

- [ ] Define formal grammar and versioned transport envelope.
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
- [ ] Add typed property schemas, resource validation, and instruction protocol versioning.
- [x] Add expression parser/evaluator tests and adversarial cases.

## Phase 3 — Runtime

- [x] Implement initial keyed identity and state slots with state preservation on same-key updates.
- [x] Implement host-granted named action dispatch with payload-size validation.
- [x] Implement initial whole-tree reconciliation for compiled instruction updates.
- [x] Add node-count, depth, duplicate-key, and action payload limits.
- [ ] Implement incremental region patches, cleanup lifecycle, and renderer error boundaries.

## Phase 4 — React Renderer and Playground

- [x] Implement initial React renderer adapter over validated instructions.
- [ ] Define a fully renderer-neutral adapter contract and lifecycle.
- [ ] Implement accessible primitive components.
- [x] Add React SSR tests for escaped text, host component registry, expression rendering, and action dispatch.
- [x] Add an end-to-end local fixture covering parse → compile → runtime → React without an external model API.
- [ ] Build standalone playground with deterministic fixtures.
- [ ] Add mobile and desktop responsive E2E tests.

## Phase 5 — Streaming

- [x] Add an incremental JSX fragment parser that emits completed top-level elements and retains only the unfinished suffix.
- [x] Connect provider AsyncIterable output to parser, compiler, and runtime updates.
- [x] Implement abort support, sequential consumption (backpressure), chunk-count and buffer limits.
- [x] Verify state preservation through runtime reconciliation on subsequent updates.
- [ ] Add region-level patch protocol, concurrent stream isolation, and browser-stream integration tests.

## Phase 6 — Security Hardening

- [ ] Complete adversarial input suite.
- [ ] Test action authorization and resource isolation.
- [ ] Test exhaustion limits and parser recovery.
- [ ] Review threat model against implementation.

## Phase 7 — Provider Integrations

- [x] Define provider-neutral AsyncIterable text stream interface.
- [x] Implement deterministic mock/replay provider.
- [x] Add OpenAI-compatible, Anthropic Messages SSE, and Gemini generateContent SSE adapters.
- [ ] Add provider-specific request/response contract tests against official API fixtures and local-model adapter.

## Phase 8 — Performance

- [ ] Establish reproducible baselines.
- [ ] Benchmark Markdown, 10/100/1000 nodes, deep trees, and rapid updates.
- [ ] Optimize only measured bottlenecks.

## Phase 9 — Release

- [ ] Complete API and integration documentation.
- [ ] Verify license/dependency compatibility.
- [ ] Configure CI, changelog, release workflow, and package publishing.
- [ ] Meet stable acceptance criteria with evidence.

## Stable acceptance criteria

The first stable release requires an end-to-end model-output-to-React path, partial streaming, preserved user state, host-mediated actions/resources, adversarial security tests, reproducible performance reports, mock-provider operation without paid APIs, and documentation sufficient for an independent integration.
