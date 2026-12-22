# Getting Started

## Requirements

- Node.js 20 or newer.
- npm.
- React 18 or newer in the host application.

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
import { compileDocument } from './packages/compiler/src/index.js';
import { OpenUIRuntime } from './packages/runtime/src/index.js';
import { createReactRenderer } from './packages/react/src/index.js';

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

## Current protocol limitations

The current parser supports a constrained JSX-like subset, not full JavaScript, React JSX, or MDX. Expressions support primitive values, explicit data identifiers, dotted property reads, arithmetic, comparisons, logical/nullish operators, unary operators, and conditionals. Calls, computed property access, globals, assignments, and function literals are rejected. Streaming currently emits completed top-level JSX elements; it does not progressively render children inside an open component.
