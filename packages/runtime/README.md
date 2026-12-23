# Runtime package

The runtime owns a validated instruction tree, keyed component state, host-granted action dispatch, and lifecycle cleanup.

The renderer-neutral `RendererAdapter` contract is declared in `src/renderer.d.ts`: adapters implement `render(instructions)` and may implement `dispose()` for platform resource cleanup. `assertRendererAdapter` validates this basic shape.

- `apply(instructions)` reconciles a full tree and preserves state for stable keyed component identities.
- `patch(key, replacement)` replaces one uniquely keyed component region while retaining state when its component type is unchanged.
- `remove(key)` removes a uniquely keyed region and invokes `onDispose` for it and descendant components.
- `onDispose(node)` is a synchronous host callback for resource cleanup. It must not be supplied from model output.
- `dispatch(action, input)` invokes only host-registered actions after JSON-data validation and payload-size checks.

Current limitations: keys must uniquely identify a target when using `patch`, `remove`, or state access. Full reconciliation cleanup is keyed-node based; unkeyed component lifecycle is not guaranteed. Renderer error boundaries and automatic renderer-managed resource lifecycle are not implemented.

## Host-owned resource resolution

`ResourceResolver` is an optional per-host/session broker. Handlers must be
registered by opaque id. Resolving an ungranted or malformed reference fails
before handler invocation. No URL is fetched by the SDK.

```js
import { ResourceResolver } from '@open-inteligenceui/runtime';
const resolver = new ResourceResolver({
  handlers: { avatar: async ({ signal }) => ({ label: signal.aborted ? '' : 'Ada' }) },
  maxConcurrent: 4, maxBytes: 262144, maxDepth: 64, timeoutMs: 10000,
});
const data = await resolver.resolve({ kind: 'resource', id: 'avatar' });
```

Results are bounded plain JSON data, not executable code or DOM handles. The
broker snapshots the handler registry, caps actual concurrent provider work,
and aborts its signal on cancellation/timeout. Uncooperative providers retain
their capacity slot until they settle; releasing early would allow unbounded
work. Cancel on unmount in trusted host components; synchronous provider code
cannot be preempted. No implicit retries, shared cache, or automatic network
access are performed. Deduplication/caching and renderer-managed resource
lifecycles remain future work.
