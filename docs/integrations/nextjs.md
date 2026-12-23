# Using Open_InteligenceUI in Next.js

Open_InteligenceUI is a library, **not** a desktop application and not a separate server to deploy. It can render generated UI inside an ordinary Next.js or React page.

## Client component example

See [OpenUIBlock.tsx](../../examples/nextjs/OpenUIBlock.tsx) for a reusable, typed component. You can render it in any Next.js App Router page:

```tsx
import { OpenUIBlock } from './OpenUIBlock';

export default function Page() {
  return <OpenUIBlock source={'<Card title="Vocabulary"><Text>hello → สวัสดี</Text></Card>'} />;
}
```

Install React and the desired package modules in your application. **The npm packages are not publicly published yet**; use the monorepo workspaces or locally packed tarballs until a reviewed prerelease becomes available.

The host app owns its components and their action implementations. `core` works headlessly and never requires React; `react` and `components` are optional adapters. No desktop installation is needed. Allocate runtime state per user/session rather than sharing a module-level runtime between server requests.

## LLM integration

The model should generate only the restricted JSX-like protocol. Your trusted backend can stream text from the chosen provider to the browser, and the browser can consume it using `OpenUIStream` with a host-owned actions allowlist.

For streaming in React, use a stable source factory rather than passing a one-shot async generator object:

```tsx
const source = React.useCallback(({ signal }: { signal: AbortSignal }) =>
  createHostUIStream({ signal }), []);

<OpenUIStream source={source} componentSchemas={schemas} />
```

React StrictMode and effect restarts create new subscriptions. The factory must return a **fresh** AsyncIterable each time; an already-started one-shot generator prop is rejected to prevent silent data loss.

- Keep API keys on the backend. Never serialize secrets into the browser bundle or model-produced UI.
- Validate component schemas and approved actions on the host side.
- Prefer locally recorded fixtures or `MockProvider` for development, so no paid model API is required.
- Do not use the headless core as a JavaScript execution sandbox.

## Current limitations

The parser is not full MDX and the streaming renderer updates when complete top-level components arrive. It does not yet progressively render incomplete nested components, and it has not been independently security audited for production.

For decoded structured region events, use `OpenUIRegionStream` instead of
`OpenUIStream`. Both remain client-side bindings:

```tsx
import { OpenUIRegionStream } from '@open-inteligenceui/react';
import { PROTOCOL_VERSION, type RegionStreamEvent } from '@open-inteligenceui/core';

const regionSource = React.useCallback(() => (async function* (): AsyncIterable<RegionStreamEvent> {
  yield { version: PROTOCOL_VERSION, seq: 1, op: 'replace', source: '<Card key="card" title="First" />' };
  yield { version: PROTOCOL_VERSION, seq: 2, op: 'patch', key: 'card', source: '<Card key="card" title="Updated" />' };
})(), []);

<OpenUIRegionStream source={regionSource} componentSchemas={schemas} />
```

The host owns the transport and decodes bounded JSON event records. The adapter
does not expose its internal region owner to model output or render another
subscription's tree. This example uses completed JSX-like fragments, not
partially parsed nested components.

The browser integration fixture lives in `examples/browser-smoke` and checks
desktop/mobile Chromium rendering, keyed component state, region isolation,
unmount cancellation and CSP. Install a browser with
`npx playwright install chromium --only-shell`, then run
`npm run test:browser`. The separate GitHub Actions browser smoke workflow
reports its result; it does not change branch protection or stable-release
policy. Mounted JSdom tests are not a substitute for this real-browser check.
