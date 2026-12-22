# Runtime package

The runtime owns a validated instruction tree, keyed component state, host-granted action dispatch, and lifecycle cleanup.

The renderer-neutral `RendererAdapter` contract is declared in `src/renderer.d.ts`: adapters implement `render(instructions)` and may implement `dispose()` for platform resource cleanup. `assertRendererAdapter` validates this basic shape.

- `apply(instructions)` reconciles a full tree and preserves state for stable keyed component identities.
- `patch(key, replacement)` replaces one uniquely keyed component region while retaining state when its component type is unchanged.
- `remove(key)` removes a uniquely keyed region and invokes `onDispose` for it and descendant components.
- `onDispose(node)` is a synchronous host callback for resource cleanup. It must not be supplied from model output.
- `dispatch(action, input)` invokes only host-registered actions after JSON-data validation and payload-size checks.

Current limitations: keys must uniquely identify a target when using `patch`, `remove`, or state access. Full reconciliation cleanup is keyed-node based; unkeyed component lifecycle is not guaranteed. Renderer error boundaries and asynchronous resource lifecycle management are not implemented.
