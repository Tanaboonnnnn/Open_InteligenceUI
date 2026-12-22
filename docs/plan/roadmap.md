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

- [ ] Validate component registry and property schemas.
- [ ] Implement safe expression grammar and interpreter.
- [ ] Reject forbidden JavaScript constructs and prototype access.
- [ ] Produce serializable runtime instructions.
- [ ] Add deterministic compiler and security tests.

## Phase 3 — Runtime

- [ ] Implement keyed identity and state slots.
- [ ] Implement event dispatch through named host actions.
- [ ] Implement patch application and cleanup.
- [ ] Add runtime limits and error boundaries.

## Phase 4 — React Renderer and Playground

- [ ] Define renderer-neutral adapter.
- [ ] Implement accessible primitive components.
- [ ] Build standalone playground with deterministic fixtures.
- [ ] Add mobile and desktop responsive E2E tests.

## Phase 5 — Streaming

- [ ] Connect incremental parser to runtime patches.
- [ ] Implement cancellation and backpressure.
- [ ] Preserve interaction state during updates.
- [ ] Test partial and concurrent streams.

## Phase 6 — Security Hardening

- [ ] Complete adversarial input suite.
- [ ] Test action authorization and resource isolation.
- [ ] Test exhaustion limits and parser recovery.
- [ ] Review threat model against implementation.

## Phase 7 — Provider Integrations

- [ ] Define provider-neutral stream interface.
- [ ] Implement mock/replay provider first.
- [ ] Add optional OpenAI-compatible, Anthropic-compatible, Gemini, and local adapters.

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
