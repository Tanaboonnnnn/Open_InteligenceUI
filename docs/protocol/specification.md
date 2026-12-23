# OpenUI Protocol — Draft 0.1

Status: pre-alpha implementation with an evolving draft protocol. This specification is intentionally narrower than JavaScript or full MDX. The current SDK parses and validates whole documents and streams complete top-level fragments; nested partial updates, transport envelopes, and stable version negotiation remain future work.

## Document model

A document is a sequence of text, restricted expressions, and component elements. The host supplies decoded string chunks; a chunk boundary may split syntax. Parsers distinguish complete nodes, pending syntax, and invalid syntax. Markdown interpretation beyond plain text is not implemented by the core.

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
- Restricted expression nodes: primitive literals, identifiers from an explicit data context, arithmetic/comparison/logical operators, conditional expressions, and safe property reads from plain data objects.

Initial forbidden syntax:

- Function and arrow-function expressions.
- Assignment, update, sequence, `new`, `this`, `super`, `await`, `yield`, imports, and class declarations.
- Arbitrary function calls, global identifiers, prototype/constructor access, and computed property access.
- JSX spread attributes and arbitrary HTML/script/style injection.

The exact grammar and limits will be frozen with parser implementation in Phase 1.

## Events and state

Events use action identifiers, for example `action="save-profile"`. The host must register and grant the action before it can run. No source-code callback is accepted. State is runtime-owned and addressed by stable component identity and state slots. Each mounted document has its own owner; node/depth and sibling-key limits apply per document. Unscoped key lookup rejects ambiguity between owners, and hosts must bound the number of mounted documents.

## Streaming behavior

Implemented now:

- The parser emits only complete top-level fragments; an opening tag without its closing structure stays pending. Nested provisional nodes and region-patch transport are not implemented yet.
- Each stream run creates a new incremental parser. The host supplies an AsyncIterable of text; React consumers should supply a fresh source factory for each effect subscription. The SDK does not own a network transport or credentials.
- The stream pulls sequentially and awaits update callbacks; the parser bounds pending bytes, and the stream bounds chunk count. Runtime node/depth limits are separately enforced per document.
- Aborting prevents further pulls, queued callbacks and commits; iterator cleanup is best effort. The host remains responsible for stopping its underlying resources and any callback already running.
- The runtime preserves keyed state within a document when applying new instructions. Nested partial rendering, region-level transport patches, and stable parser snapshot identifiers are future design.

## Versioning and compatibility

Future design (not implemented in the current branch): documents declare a protocol major/minor version in transport metadata. Major changes may break grammar or semantics. Minor changes add backward-compatible syntax or component metadata. Unknown major versions fail closed. Unknown optional metadata may be ignored only when explicitly marked optional.

## Error model

Future design: diagnostics include stable code, severity, message, source start/end offsets, and optional recovery hint. The current SDK exposes parser/compiler/runtime errors; a stable cross-package diagnostic envelope is not implemented. Unsafe constructs are rejected; the parser must not attempt a permissive reinterpretation that changes their meaning.

## Example host contract (illustrative)

```ts
interface HostCapabilities {
  actions: ReadonlyMap<string, (input: unknown) => Promise<unknown>>;
  resources: ResourceResolver;
  limits: RuntimeLimits;
}
```

This is a design sketch, not a shipped API.
