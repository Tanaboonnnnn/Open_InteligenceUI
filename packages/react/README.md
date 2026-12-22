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
