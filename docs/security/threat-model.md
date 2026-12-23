# Threat Model

Status: initial design baseline; must be revisited against the implemented system and adversarial tests.

## Assets

- Host application data, credentials, and user session.
- Integrity of the host DOM and application state.
- User interaction intent and approved actions.
- Availability of the host page and runtime.
- Confidentiality of data supplied to model-generated UI.

## Adversaries and inputs

- Malicious or compromised model/provider output.
- Prompt-injected content embedded in retrieved documents or tool results.
- Malformed or adversarial streaming sequences.
- Malicious component props, event names, URLs, and resource declarations.
- Resource-exhaustion payloads (deep trees, huge strings, high node counts, rapid patches).
- Compromised or overly permissive host integrations.

## Primary threats and controls

| Threat | Initial controls | Verification required |
|---|---|---|
| Script execution / XSS | No eval/Function; AST interpreter; text escaping; safe component props | Script payload corpus, DOM assertions |
| Host DOM compromise | Renderer boundary; no model DOM handles | Integration tests asserting no ambient DOM access |
| Data exfiltration | No model network API; host-mediated resources; origin policy | Canary data and denied-egress tests |
| Unauthorized actions | Named actions, host allowlist, schema validation, explicit grants | Negative capability tests |
| Prototype pollution | Plain-data normalization; reject prototype-related keys | Fuzzed object/expression tests |
| CPU/memory exhaustion | Limits for bytes, depth, nodes, expressions, patches, resources, time | Deterministic stress tests and benchmarks |
| Stream confusion | Incremental parser state machine; source spans; fail-closed recovery | Chunk-boundary fuzzing and malformed fixtures |
| Resource abuse | Host resolver, dedupe, cancellation, timeout, size/origin limits | Resolver integration tests |
| State hijacking | Stable keys, scoped state slots, validated patches | State persistence and key-collision tests |

## Security architecture

The default design avoids executing model-authored JavaScript altogether. The parser creates syntax trees; a validator rejects unsupported syntax; a small interpreter evaluates only explicitly allowed expression nodes. React receives validated descriptions and trusted runtime callbacks created by the host runtime, never callback source text from the model.

A Worker may improve responsiveness but is not a security boundary by itself. If a future backend executes general JavaScript, it requires a separate security review and an isolation design such as an appropriately sandboxed cross-origin/opaque-origin frame, strict message schemas, CSP, capability mediation, resource limits, and defense-in-depth. No claim of complete isolation is made in this draft.

## Required runtime limits (values to be measured and finalized in implementation)

- Maximum input bytes and buffered stream bytes.
- Maximum parse depth, AST nodes, attributes, and expression operations.
- Maximum patch rate and pending patch queue.
- Maximum concurrent resource requests, resource bytes, and request duration.
- Maximum action payload size and action execution duration.

Defaults must be finite and documented. Limits must be configurable by the host within safe hard ceilings.

## Residual risks

- Host-provided components may introduce vulnerabilities.
- Incorrect sanitization in a custom renderer may reintroduce injection.
- Host action handlers may perform unsafe operations despite bridge validation.
- Browser isolation guarantees vary by platform and configuration.
- Denial of service cannot be fully prevented in an untrusted host environment.

## Release gate

No stable release until the threat model is mapped to implemented controls, adversarial tests pass, security documentation reflects actual behavior, and an independent review is considered for any general-purpose code execution feature.
## Action payload resource bounds and invalid configuration

The action dispatcher admits dense plain JSON arrays and plain objects, with no
accessor invocation, cycles, custom prototypes, non-finite numbers or executable
serialization hooks. Arrays with named enumerable properties are rejected:
ordinary JSON serialization would omit those properties even though the handler
could otherwise receive them. UTF-8 JSON byte cost is checked during
normalization before an oversized serialized result is constructed, including
keys, escaped strings, punctuation and every repeated alias occurrence. A
defensive final serialized-size check remains. Sparse arrays reject without
expanding holes. The default `maxActionDepth` is 64 with root value depth zero;
the existing `maxActionBytes` default is 65,536. Trusted hosts may configure
stricter values, including zero.

Parser, compiler and runtime numeric limits require nonnegative safe integers;
omitted/nullish options retain existing defaults. NaN, infinities, negative,
fractional and coercible string values cannot silently disable limits.
These are input validation controls, not isolation from arbitrary executable
host JavaScript objects or a sandbox for trusted action handlers.

## Additional candidate review controls

- Standalone and attribute expressions share the configured expression-length
  cap; non-finite numeric literals and out-of-schema action strings reject.
- Raw streams and decoded region streams have cumulative UTF-8 source/payload
  budgets in addition to per-frame and node-count limits. Progressive parsing
  already bounds the complete source document. Previously accepted interactive
  frames remain on an error; no frame is replayed.
- Rendered expression data is normalized as bounded plain JSON before any
  array mapping or serialization. This prevents getter/serialization-hook
  invocation, sparse-array expansion and recursive output amplification. The
  React adapter applies a shared default 1 MiB render-data budget and depth
  limit to one render. Known reserved prototype and DOM/event escape props
  reject regardless of model schema.
- Resource descriptors are inert opaque ids; the host broker validates a
  separate grant, bounds result data and provider concurrency, and relays
  cancellation/timeout without prematurely releasing noncooperative slots.
  Trusted host code remains responsible for URL/origin authorization.
- The progressive default preview has no model props, expression evaluation,
  host components or action/resource execution. It commits interactive
  instructions only after complete source validation.

The real-browser checks are separate from mounted JSdom tests. No claim of
browser CSP enforcement, hardened isolation against arbitrary host JavaScript,
automatic resource deduplication, or completed independent production audit
is made by local test results.
