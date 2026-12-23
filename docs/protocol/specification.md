# OpenUI Protocol — Draft 0.1

Status: pre-alpha implementation with an evolving draft protocol. This specification is intentionally narrower than JavaScript or full MDX. The current SDK parses and validates whole documents and streams complete top-level fragments; nested partial updates, streaming transport envelopes, and stable version negotiation remain future work.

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

### Implemented document grammar (draft)

The following grammar describes the current parser, not full JavaScript/JSX. Names are greedily lexed; closing names must match exactly. The compiler separately validates component names, allowed properties, and expressions.

```ebnf
Document = { Node } ;
Node = Element | Expression | Text ;
Element = "<", ComponentName, { Space, Attribute }, Space,
          ( "/>" | ">", { Node }, "</", ComponentName, Space, ">" ) ;
Attribute = Name, [ Space, "=", Space, Value ] ;
Value = QuotedString | Expression | "true" | "false" | "null" | Decimal ;
Name = /[A-Za-z_$][A-Za-z0-9_$:.-]*/ ;
ComponentName = /[A-Z][A-Za-z0-9_$:.-]*/ ;
Decimal = /-?(0|[1-9][0-9]*)(\.[0-9]+)?/ ;
Space = { whitespace } ;
Text = one or more characters other than "<" and "{" ;
Expression = "{", balanced expression text, "}" ;
```

Quoted strings accept single or double quotes and backslash escapes. Braced expressions account for nested braces and quoted strings; the compiler rejects unsupported expression syntax such as calls, computed property access, and arbitrary JavaScript. Bare attributes represent `true`. Comments/declarations, duplicate attributes, mismatched tags, and unclosed syntax are not valid completed documents. Numeric attribute literals are decimal; the compiler's expression syntax is separate. Limits are enforced by the parser/compiler/runtime. The grammar is not yet a stable compatibility promise.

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

The core now accepts an optional host-owned versioned document envelope. The existing raw-string API remains unchanged.

```js
import { PROTOCOL_VERSION, parseDocumentEnvelope } from '@open-inteligenceui/core';
const result = parseDocumentEnvelope({ version: PROTOCOL_VERSION, source: '<Text>Hello</Text>' });
```

The only accepted version is `{ major: 0, minor: 1 }`. Both fields are nonnegative safe integers and the envelope and version objects have exactly the required own data fields. Non-plain objects, getters and unknown fields are rejected. `validateProtocolVersion` may be used against host-supplied stream metadata before opening a stream; the SDK does not negotiate or frame remote transport. Unsupported major or minor versions currently fail closed. Future compatible minor versions and optional metadata require an explicit compatibility policy; do not infer support for them.

## Error model

Future design: diagnostics include stable code, severity, message, source start/end offsets, and optional recovery hint. The current SDK exposes parser/compiler/runtime errors; the versioned document entrypoint additionally exposes `ProtocolError` codes `INVALID_ENVELOPE` and `UNSUPPORTED_PROTOCOL_VERSION`. A stable cross-package diagnostic envelope is not implemented. Unsafe constructs are rejected; the parser must not attempt a permissive reinterpretation that changes their meaning.

## Example host contract (illustrative)

```ts
interface HostCapabilities {
  actions: ReadonlyMap<string, (input: unknown) => Promise<unknown>>;
  resources: ResourceResolver;
  limits: RuntimeLimits;
}
```

This is a design sketch, not a shipped API.
