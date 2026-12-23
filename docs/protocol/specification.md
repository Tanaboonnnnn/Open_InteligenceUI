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

The additive draft `toDiagnostic(error)` normalizes known SDK errors into code, severity, and message. Parser and compiler locations use UTF-16 source offsets (lines/columns are one-based); expression offsets are relative to the expression source. Historical stream errors have mixed offset units, so `legacyStreamOffset` is reported separately and never labeled an absolute source or byte location. Unknown host errors receive a generic message without raw stack or cause. Specific protocol/resource codes are preserved; current codes are draft 0.1, not a stable release contract. The diagnostic is host-facing, not automatically sent to a model. Existing Error classes and throw semantics remain unchanged. Unsafe constructs are rejected; the parser must not attempt a permissive reinterpretation that changes their meaning.

## Example host contract (illustrative)

```ts
interface HostCapabilities {
  actions: ReadonlyMap<string, (input: unknown) => Promise<unknown>>;
  resources: ResourceResolver;
  limits: RuntimeLimits;
}
```

This is a design sketch, not a shipped API.

## Draft structured region stream (additive 0.1)

`runRegionStream` is a headless host adapter over an AsyncIterable of decoded
JSON data records. Every record has exactly `version` (0.1), `seq` (positive
safe integer), and `op`, plus the operation-specific fields below:

| Operation | Other fields | Semantics |
|---|---|---|
| `replace` | `source` | Replace the host-owned region with a complete compiled document. Required at sequence 1. |
| `patch` | `key`, `source` | Replace exactly one unambiguous keyed component with one complete compiled component of the same literal key. |
| `remove` | `key` | Remove exactly one unambiguous component from the same host-owned region. |

Sequence must start at 1 and increment by one, with no gaps or replays. An empty
stream is not a successful replacement. Unknown fields, unsupported version,
accessors, missing fields and unknown operations reject; event values are
snapshotted before use. Use host-decoded plain JSON data, not hostile executable
JavaScript objects such as Proxies. The owner is a separate trusted symbol or
object argument; event records cannot contain it. All source is validated
against the host component/action registry before runtime mutation. Equal
component type and key retain state using the existing runtime rules; type
changes may reset state. A patch source must be exactly one component, without
extra top-level text nodes.

The default maximum is 10,000 frames and 1 MiB of UTF-8 bytes per event's
`source` and `key` strings combined; these positive safe-integer limits are
independent of compiler and runtime policy. A separate default 1 MiB cumulative `maxTotalPayloadBytes` counts all accepted frame source+key strings, including patches and removals. Hosts can explicitly tune the stream budget; a new stream must begin with replace. These limits do **not** bound wire bytes:
the host transport must cap raw messages before decoding.

Different owners may stream concurrently; this entry point rejects overlapping
streams for the same runtime and owner. The host must not directly mutate a
leased region. Updates are committed per frame and the host callback is awaited
before the next event. A failing frame is not published. Previously applied
frames remain; no automatic replay or rollback occurs if an error, including
a trusted callback error, happens after a commit. Abort releases the stream
lease and requests upstream iterator cleanup. A pending trusted callback may
continue running after cancellation and must honor the host's cancellation
signal. Cancel before clearing/unmounting a region; clearing by itself is
not cancellation. End-of-iterable signals completion, not a final wire event.

This additive API enables explicit region edits after complete source fragments.
It does **not** implement incremental nested partial AST rendering, network
framing/serialization or remote resources. The React binding supports host-decoded region events. Separate opt-in progressive preview exposes still-open nested structure as inert observations; region edit sources themselves must be complete.

## Opt-in opaque resource references

A component schema may declare a property with `type: "resource"`. The host
supplies a separate `resources` allowlist for each compilation or stream. Only
literal opaque ids (1–128 ASCII letters, digits, dot, underscore, hyphen;
initial letter or digit) are supported; expressions and raw URLs are rejected.
The generated instruction contains `{kind:"resource",id:"avatar"}`, never a
resolver function, direct URL, credential or network instruction. For streaming,
grants are snapshotted per subscription; abort/restart to revoke a grant.

React forwards references to registered trusted host components only, refusing
intrinsic DOM tag delivery. A separate host-owned `ResourceResolver` must grant
the same id if a host component elects to resolve it. The resolver dispatches
only registered handlers, imposes limits, and performs no default fetch.
Trusted host handlers and components remain responsible for origin checks,
authorization and cancellation; use a separate broker per authorized
user/session. The document/region protocol version remains draft 0.1; resource
schema is opt-in and existing non-resource schemas are unchanged.

## Versioned compiled output

`compileDocumentEnvelope({version, source}, hostOptions)` validates the exact
source envelope and compiles using the same host component, action, resource
registry and limits as `compileDocument`. Complete results contain the
negotiated draft version, status and compiled instructions; pending results
contain the version and pending status, **no** instructions. Invalid syntax,
unsupported versions and disallowed host capabilities still throw. The version
labels the output schema, not a trust certificate. There is no new API that
admits model-supplied compiled instruction envelopes; `runtime.apply` remains
a host-trusted compiled-data entrypoint.

## Nested progressive preview (opt-in)

The incremental tokenizer and tree parser expose nested preview observations
without synthesizing missing syntax. Preview types are distinct from AST
instructions and cannot be passed directly to the compiler. Completed token
grammar is shared with the document parser, and fatal errors invalidate the
current preview. `runProgressiveUIStream` emits those snapshots to a trusted
host callback and commits compiled interactive instructions once the whole
document ends. In React, `OpenUIProgressiveStream` defaults to escaped text
and generic layout only before that commit. No model props, expression
evaluation, registered host components, actions, or resource resolution are
used by the default pending preview. A host-provided preview renderer is
trusted and responsible for maintaining this boundary. Completed region
patch streaming remains a separate interactive API.
