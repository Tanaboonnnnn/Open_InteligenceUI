# ADR 0001: Constrained JSX Authoring with React Renderer

- Status: Accepted
- Date: 2026-12-23

## Context

The project owner selected JSX syntax, React renderer, MIT license, and both reusable framework and standalone web application scope. Familiar JSX enables composable interfaces, but arbitrary model-authored JavaScript creates a large execution and isolation risk.

## Decision

Use JSX-like syntax with a restricted expression grammar. Parse to typed AST and interpret allowed expressions; do not evaluate generated JavaScript. Use React as the first renderer behind a renderer-neutral interface. Ship the framework and playground as separate deliverables in one repository. Use MIT.

## Consequences

Positive: familiar authoring syntax, model/provider independence, auditable expression semantics, and a clear renderer boundary.

Trade-offs: the syntax is not full JavaScript; callbacks must be named host actions; some patterns familiar from React cannot be expressed. Full JavaScript execution, if ever needed, requires a separate opt-in design and security review.