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
