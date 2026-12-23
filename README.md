# Open_InteligenceUI

**Open_InteligenceUI** is an original, reusable TypeScript-friendly JavaScript framework for rendering model-authored interfaces from a constrained JSX-like protocol. Embed it in React or Next.js apps without a desktop installation.

> **Pre-alpha (0.1.0-alpha.1)** — this is not a stable or security-audited release. Inspired by public descriptions of rich, streaming UI systems; it is neither affiliated with nor protocol-compatible with any proprietary implementation.

## Framework packages

This repository is an **npm workspaces monorepo**. The GitHub project name is `Open_InteligenceUI`; npm package names use the lowercase scope `@open-inteligenceui/*`.

| Package | Responsibility | Requires React? |
|---|---|---|
| `@open-inteligenceui/core` | Headless parser, compiler, runtime, streaming API | No |
| `@open-inteligenceui/parser` | Constrained JSX document AST | No |
| `@open-inteligenceui/compiler` | Validation, expression handling, instructions | No |
| `@open-inteligenceui/runtime` | Keyed state, actions, patching, host resource resolver | No |
| `@open-inteligenceui/streaming` | Provider-neutral streams, tokenizer and partial tree | No |
| `@open-inteligenceui/react` | React provider, source, region and progressive bindings | React peer dependency |
| `@open-inteligenceui/components` | Optional React primitives and schemas | React peer dependency |
| `@open-inteligenceui/providers` | Offline mock fixtures only | No |

`apps/playground` is a **developer example**, never a dependency of the SDK. The headless core works without React, any AI provider, or a hosted API.

### Example: embed in React

```jsx
import React from 'react';
import { OpenUIRuntime } from '@open-inteligenceui/core';
import { OpenUIProvider, OpenUI } from '@open-inteligenceui/react';
import { createDefaultComponentRegistry, getDefaultComponentSchemas } from '@open-inteligenceui/components';

const components = createDefaultComponentRegistry(React);
const schemas = getDefaultComponentSchemas();

export default function Page({ modelOutput }) {
  // One runtime per mounted app instance; never share user state through a server singleton.
  const runtime = React.useMemo(() => new OpenUIRuntime(), []);
  return (
    <OpenUIProvider runtime={runtime} components={components}>
      <OpenUI source={modelOutput} componentSchemas={schemas} />
    </OpenUIProvider>
  );
}
```

This example describes the SDK's React API, **not** a currently published package on npm. To test today, clone the repository, run `npm ci`, and use workspace-linked packages or packed tarballs. See [External Consumer Testing](docs/getting-started.md).

### Stream from an existing application — no SDK credentials

```jsx
import { OpenUIStream } from '@open-inteligenceui/react';

// React can restart effects, so supply a factory that creates a NEW stream.
// createHostUIStream is implemented by your own backend/client integration.
// Render inside the OpenUIProvider from the example above.
const source = React.useCallback(({ signal }) => createHostUIStream({ signal }), []);
<OpenUIStream source={source} componentSchemas={schemas} />
```

`@open-inteligenceui/core` never connects to an LLM. The optional `@open-inteligenceui/providers` package contains **only offline MockProvider fixtures**, not OpenAI/Gemini/Anthropic/Ollama clients. No API key is configured or stored by this framework.

Each `OpenUI` or `OpenUIStream` instance owns an independent document region. Runtime `maxNodes`, `maxDepth`, and sibling-key checks apply **per document**, not to the total number of mounted components. Keys may repeat across documents; unscoped key/state operations reject ambiguous keys. The host application must bound its number of mounted documents.

### Choose a streaming mode

| Mode | Input | Updates |
|---|---|---|
| `OpenUIStream` / `runUIStream` | Host text chunks | Completed top-level elements as they arrive |
| `OpenUIRegionStream` / `runRegionStream` | Host-decoded draft versioned events | Explicit keyed replace/patch/remove within one owned region |
| `OpenUIProgressiveStream` / `runProgressiveUIStream` | Host text chunks | Inert nested preview while parsing, one validated interactive commit at EOF |

All modes leave model transport to the host. Progressive preview does not
execute expressions, mount actual host components, dispatch actions, or
resolve resources until the final validated document; its default React
preview renders only escaped text and generic layout. Custom preview renderers
are trusted host code. See [API overview](docs/api/overview.md),
[Next.js integration](docs/integrations/nextjs.md), and the
[protocol specification](docs/protocol/specification.md).

The optional `ResourceResolver` dispatches only registered opaque resource ids. Trusted React components can use `useOpenUIResource` to cancel requests on id change or unmount; scoped view error boundaries protect sibling regions.
There is no built-in URL fetcher, credential store or external model client.
Host applications choose the approved data, components, action/resource grants,
and rendering limits.

## Goals

- Compose text, Markdown, layouts, forms, media, and visualizations from model output.
- Stream incomplete documents and render safe, useful regions progressively.
- Preserve component identity and user state across incremental updates.
- Support React first while keeping protocol, compiler, and runtime packages renderer-independent.
- Run without a paid model API through deterministic fixtures and a mock provider.
- Treat all model-authored input as untrusted.

## Security position

The selected JSX architecture does **not** mean executing arbitrary JavaScript. Model output is parsed to an AST, validated against a deliberately small expression and component allowlist, and interpreted by a runtime. No `eval`, `Function`, dynamic imports, direct DOM access, filesystem access, or model-controlled network access is permitted in the core.

## Design

See [Architecture](docs/architecture/overview.md), [Protocol](docs/protocol/specification.md), and [Threat Model](docs/security/threat-model.md).

## Try it locally

See [Getting Started](docs/getting-started.md). Run `npm ci`, `npm run dev` for the optional playground, `npm test` for tests, `npm run check:types` for public declarations, and `npm run test:consumer` for an independent packed-package installation smoke test. Run `node benchmarks/streaming-workloads.js` for local deep-tree, patch, preview and SSR measurements. See the [release checklist](docs/release/checklist.md) for what remains before 1.0.

## Development status

Core parsing, compilation, runtime state/reconciliation, host-supplied streams, versioned region events, nested inert previews, opaque resource resolution, React bindings and a developer playground exist. The SDK is still a draft. Full Markdown support, browser verification, automatic host-resource lifecycle, compatibility freeze and production security review remain in progress. See [the roadmap](docs/plan/roadmap.md). No stable API or security certification is claimed yet.

## License

MIT. See [LICENSE](LICENSE).
