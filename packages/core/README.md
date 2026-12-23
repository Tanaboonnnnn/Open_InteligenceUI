# Open_InteligenceUI Core

Provider-agnostic, renderer-neutral entry point for the **Open_InteligenceUI** framework. It re-exports the parser, compiler, expression interpreter, runtime, renderer contract, and streaming orchestration.

```js
import { compileDocument, OpenUIRuntime } from '@open-inteligenceui/core';
```

React is **not** a dependency of this package. Use `@open-inteligenceui/react` only in applications that need React rendering. The playground is not included in any SDK package.

This is pre-alpha source packaging; npm public publication and stable protocol guarantees have not occurred.

## Draft versioned region stream

For a host-decoded, structured stream of complete region edits, the core also
exports `runRegionStream` and `validateRegionEvent`:

```js
import { PROTOCOL_VERSION, OpenUIRuntime, runRegionStream } from '@open-inteligenceui/core';
const runtime = new OpenUIRuntime();
const owner = Symbol('host-owned-region');
await runRegionStream({
  runtime, owner, components: { Text: { props: ['key'] } },
  source: (async function* () {
    yield { version: PROTOCOL_VERSION, seq: 1, op: 'replace', source: '<Text key="a">First</Text>' };
    yield { version: PROTOCOL_VERSION, seq: 2, op: 'patch', key: 'a', source: '<Text key="a">Updated</Text>' };
    yield { version: PROTOCOL_VERSION, seq: 3, op: 'remove', key: 'a' };
  })(),
});
```

This is headless and host-owned: the model cannot select an owner, submit raw
runtime instructions, or bypass approved component/action registries. The host
decodes the transport and bounds raw input before parsing JSON. This API accepts
complete edits, not partial nested syntax or a built-in network transport.
