# Getting Started

The project is **Open_InteligenceUI**, a reusable framework. The `apps/playground` application is for development only; it is **not** required in downstream websites.

## Requirements

- Node.js 20 or newer.
- npm.
- React 18 or newer **only** if you use the optional React rendering package; the five headless packages do not require React.

## Install dependencies

```bash
npm ci
```

## Run the local playground

```bash
npm run dev
```

Open the local URL printed by Vite (normally `http://127.0.0.1:5173`). The playground uses a deterministic local example and does not require a model API key.

## Run tests and production build

```bash
npm test
npm run build
npm run benchmark
```

## Use the pipeline in an application

```js
import React from 'react';
import { compileDocument, OpenUIRuntime } from '@open-inteligenceui/core';
import { createReactRenderer } from '@open-inteligenceui/react';

const componentDefinitions = {
  Card: { props: ['title', 'key'], requiredProps: ['title'] },
  Text: { props: [] },
  Button: { props: ['action'] },
};

const runtime = new OpenUIRuntime({
  actions: { refresh: async () => refreshApplicationData() },
});

const result = compileDocument(
  '<Card title="Summary" key="summary"><Text>Hello</Text><Button action="refresh">Refresh</Button></Card>',
  { components: componentDefinitions, actions: ['refresh'] },
);

if (result.status === 'complete') {
  const instructions = runtime.apply(result.instructions);
  const renderer = createReactRenderer({
    React,
    components: { Card: MyCard, Text: 'p', Button: MyButton },
    runtime,
  });
  const elements = renderer.render(instructions);
  // Render `elements` inside the host application's React tree.
}
```

The host owns component implementations, action handlers, and data passed to the expression evaluator. Never construct the host component registry or action map from model output. Keep API credentials on a trusted server.

## External consumer testing

Each package in `packages/` has its own ESM `exports`, `types`, MIT `LICENSE`, and version. npm workspaces links them locally while developing. To prove these are installable rather than only source-linked modules, run:

```bash
npm run check:types
npm run test:consumer
```

The consumer test packs all eight packages into npm tarballs and tests a React consumer. It also installs **only the five headless packages** into a second isolated project outside the repository and verifies React cannot be resolved there. It uses no paid API or running desktop program. Temporary files are cleaned up from an OS-managed temporary directory.

**The packages have not yet been published to npm.** For now clone the repo and use workspaces, install package tarballs, or reference a release artifact when one is produced. `npm install @open-inteligenceui/core` is the intended *future* command, not a verified public registry installation.

## Current protocol limitations

The current parser supports a constrained JSX-like subset, not full JavaScript, React JSX, or MDX. Expressions support primitive values, explicit data identifiers, dotted property reads, arithmetic, comparisons, logical/nullish operators, unary operators, and conditionals. Calls, computed property access, globals, assignments, and function literals are rejected. The original stream emits completed top-level elements, the region stream accepts complete keyed edits, and opt-in progressive mode exposes inert nested previews before committing a validated document at EOF. The SDK is not full MDX or a production sandbox.


Optional peer-version compatibility check:

```bash
npm run test:compat:react18
```

This uses the same separately packed eight SDK packages and installs pinned
React/ReactDOM 18.3.1 plus jsdom in an isolated external consumer. It actually
runs the mounted region/progressive/resource/error-boundary tests against
that peer version. The standard consumer smoke uses React 19.3.1. Neither
mounted jsdom run replaces the real-browser integration results.
