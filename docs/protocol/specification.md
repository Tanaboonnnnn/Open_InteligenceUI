# OpenUI Protocol — Draft 0.1

Status: design draft; not yet implemented. This specification is intentionally narrower than JavaScript or full MDX.

## Document model

A document is a sequence of Markdown/text segments and component elements. A stream may end at any byte boundary. Parsers must distinguish complete nodes, pending syntax, and invalid syntax.

## JSX-like elements

```jsx
<Card title="Weekly summary" key="summary">
  <Text>Revenue increased.</Text>
  <Button action="refresh">Refresh</Button>
</Card>
```

Element and attribute names are case-sensitive. Component names resolve only through the host-provided registry. Unknown components are validation errors, not HTML fallbacks.

## Attribute values

Initial allowed values:

- String, number, boolean, and null literals.
- Arrays and object literals containing only allowed literal values.
- Restricted expression nodes: primitive literals, identifiers from an explicit data context, arithmetic/comparison/logical operators, conditional expressions, and safe property reads from plain data objects.

Initial forbidden syntax:

- Function and arrow-function expressions.
- Assignment, update, sequence, `new`, `this`, `super`, `await`, `yield`, imports, and class declarations.
- Arbitrary function calls, global identifiers, prototype/constructor access, and computed property access.
- JSX spread attributes and arbitrary HTML/script/style injection.

The exact grammar and limits will be frozen with parser implementation in Phase 1.

## Events and state

Events use action identifiers, for example `action="save-profile"`. The host must register and grant the action before it can run. No source-code callback is accepted. State is runtime-owned and addressed by stable component identity and declared state slots.

## Streaming behavior

- A complete opening tag may produce a provisional node before its children arrive.
- Missing closing tags at the current stream boundary are pending, not automatically committed as final document structure.
- Parser snapshots expose stable IDs only when identity can be determined safely.
- New patches preserve state for unchanged keyed nodes.
- Cancellation stops parsing and resource work for the cancelled stream.
- Backpressure and maximum buffered bytes are explicit transport/runtime settings.

## Versioning and compatibility

Documents declare a protocol major/minor version in transport metadata. Major changes may break grammar or semantics. Minor changes add backward-compatible syntax or component metadata. Unknown major versions fail closed. Unknown optional metadata may be ignored only when explicitly marked optional.

## Error model

Diagnostics include stable code, severity, message, source start/end offsets, and optional recovery hint. Unsafe constructs are rejected; the parser must not attempt a permissive reinterpretation that changes their meaning.

## Example host contract (illustrative)

```ts
interface HostCapabilities {
  actions: ReadonlyMap<string, (input: unknown) => Promise<unknown>>;
  resources: ResourceResolver;
  limits: RuntimeLimits;
}
```

This is a design sketch, not a shipped API.