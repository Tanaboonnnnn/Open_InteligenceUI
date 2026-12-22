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

## Limitations

This is a low-level adapter, not yet a React provider, streaming hook, component library, or complete renderer-neutral lifecycle contract.
