# React renderer

The React adapter consumes validated runtime instructions and maps component names only through a host-supplied component registry. React escapes text children by default. Expression values are evaluated against host-supplied data using the restricted interpreter, then object values are sanitized before serialization. Named actions are routed through the host runtime; model output never supplies callback source code.

React is a peer dependency (`>=18`). The repository uses React 19 for renderer tests.

## Example

```ts
const renderer = createReactRenderer({
  React,
  components: { Card: MyCard, Text: 'span', Button: MyButton },
  runtime,
  data: { account: { displayName: 'Tian' } },
});

const elements = renderer.render(compiled.instructions);
```

The host component registry is trusted application configuration. Never populate it from model output.

## React streaming bindings

`createOpenUIReactBindings(React)` additionally returns `OpenUIProvider`, `OpenUIStream`, and `useOpenUIRuntime`. The provider supplies the host runtime, component map, and expression data. `OpenUIStream` consumes a provider `AsyncIterable`, compiles completed top-level JSX fragments, and updates React as each fragment arrives. Pass component schemas and granted action names explicitly. Memoize `messages`, `componentSchemas`, `actions`, `components`, and `data` in the host to avoid restarting the effect on every render.

```jsx
const { OpenUIProvider, OpenUIStream } = createOpenUIReactBindings(React);

<OpenUIProvider runtime={runtime} components={hostComponents} data={appData}>
  <OpenUIStream
    provider={provider}
    messages={messages}
    componentSchemas={componentSchemas}
    actions={['refresh']}
  />
</OpenUIProvider>
```

## Limitations

This is not yet a complete renderer-neutral lifecycle contract. Streaming currently commits completed top-level JSX components; children inside an open component are not progressively rendered.

### Versioned region streams

`OpenUIRegionStream` consumes the core's draft decoded `RegionStreamEvent`
AsyncIterable. Supply a stable source factory returning a fresh iterable for
every effect subscription, just as with `OpenUIStream`. The component creates
its own host-only region owner per subscription. A valid keyed patch preserves
the mounted React component's state; sibling regions never become its rendered
instructions. The React `onUpdate` callback receives only this subscription's
tree. Abort stops consumption; unmount cancels and clears that owner's region.
No model provider credentials or network client are included. See
`packages/core/README.md` for the replace/patch/remove event format.

This supports complete explicit region edits, not progressive rendering of
still-open nested source syntax.

### Nested progressive preview

Use `OpenUIProgressiveStream` with the same host source factory, component
schemas and action/resource grants. It shows nested progressive updates before
the enclosing element closes, using a deliberately inert built-in preview
(escaped text and generic layout only). It does not mount registered components
or interpret expressions, action props, URLs or resource references before
the full document has passed compilation. The final real components mount once
at EOF; user interactions during an interactive region stream instead use the
region-patch binding. There is no claim of preserving component state from
inert preview to the interactive document.

A trusted host may optionally provide `renderPreview(preview)` for its own
presentation. That callback is responsible for remaining inert; the SDK's
default preview never calls it unless explicitly supplied. Cancellation and
unmount discard the current preview and clear only that subscription's region.

### Render safety limits

The renderer bounds the total rendered text, literal property strings and
normalized expression data for each render (default 1 MiB), with an independent
expression-value nesting limit of 64. Set `renderLimits={{maxRenderBytes: ...,
maxRenderDepth: ...}}` on `OpenUIProvider`, or direct adapter options. Host
expression data must be bounded plain JSON; sparse arrays, executable
serialization hooks, accessors, cycles and non-finite numbers are rejected.
Reserved prototype/DOM escape properties and React-style event handler props
cannot be supplied by model markup. Only host action grants produce callbacks.
The host must still register safe components and disclose only data intended
for model-generated UI.

### Resource lifecycle in a trusted host component

`useOpenUIResource(resolver, reference)` is a host-side React hook for opaque
resource descriptors. Supply a stable, single-session `ResourceResolver`
instance and obtain the reference from a granted resource property. The hook
returns `idle`, `pending`, `ready` (with `value`), or `error` (with
`error`). It resolves only in an effect (no SSR request), aborts on id or
resolver change and unmount, and ignores stale completions. A stable id does
not retrigger on ordinary rerenders, but there is no implicit shared cache or
retry. A provider that ignores abort occupies its resolver slot until it
actually settles. Trusted component code still owns the interpretation of
the returned data and any resulting egress.

### Render error boundaries

Real React bindings wrap their inner view in a scoped error boundary. A
trusted child render/lifecycle failure displays the supplied fallback (or an
alert), unmounts the failed subscription, aborts outstanding pulls, and clears
only that view's region. Changing source or relevant host configuration
allows recovery; `resetKey` explicitly requests a retry for unchanged inputs.
Changing only the fallback does not restart a failed view. `onError` is an
optional host callback. These boundaries do not catch SSR child failures,
event-handler exceptions, arbitrary async host failures, or errors thrown
by the fallback itself. The injected lightweight test harness without
`React.Component` does not provide a class boundary.
