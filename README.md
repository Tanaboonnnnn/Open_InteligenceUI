# OpenUI Runtime

An original, open-source runtime for rendering model-authored interfaces from a constrained JSX-like protocol.

> Status: Phase 0 — architecture and threat-model baseline. This project is inspired by public descriptions of rich, streaming UI systems; it is not affiliated with or compatible with any proprietary implementation.

## Goals

- Compose text, Markdown, layouts, forms, media, and visualizations from model output.
- Stream incomplete documents and render safe, useful regions progressively.
- Preserve component identity and user state across incremental updates.
- Support React first while keeping protocol, compiler, and runtime packages renderer-independent.
- Run without a paid model API through deterministic fixtures and a mock provider.
- Treat all model-authored input as untrusted.

## Security position

The selected JSX architecture does **not** mean executing arbitrary JavaScript. Model output is parsed to an AST, validated against a deliberately small expression and component allowlist, and interpreted by a runtime. No `eval`, `Function`, dynamic imports, direct DOM access, filesystem access, or model-controlled network access is permitted in the core.

## Planned packages

See [Architecture](docs/architecture/overview.md), [Protocol](docs/protocol/specification.md), and [Threat Model](docs/security/threat-model.md).

## Try it locally

See [Getting Started](docs/getting-started.md). Run `npm ci`, then `npm run dev` for the local playground, `npm test` for tests, and `npm run build` for a production bundle. See the [release checklist](docs/release/checklist.md) for what remains before 1.0.

## Development status

Phase 0 is documented. Initial parser, expression compiler, component/action validation, runtime state/reconciliation primitives, React renderer, incremental JSX fragment streaming, mock/OpenAI-compatible/Anthropic/Gemini text providers, and a local playground are implemented. Full Markdown streaming, browser interaction tests, complete component library, and production security review remain in progress. See [the roadmap](docs/plan/roadmap.md). No stable API or security certification is claimed yet.

## License

MIT. See [LICENSE](LICENSE).
