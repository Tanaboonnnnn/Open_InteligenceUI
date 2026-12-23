# Open_InteligenceUI — Internal Security Review (2026-12-23)

Scope: full pre-alpha framework source, including model-input parser/compiler, runtime host-action bridge, React adapter, provider streaming, and release scripts. Reviewed by the implementation assistant; **this is not an independent third-party review**. The ComGu worker endpoint returned `Tool agents not found`, so the independent-review release gate remains **BLOCKED**.

## Verified defects fixed in this PR

Each regression below was run against the original failing behavior and then passed after a targeted fix.

| Severity | Category | Finding and evidence | Fix and regression |
|---|---|---|---|
| Medium | A05 Security Misconfiguration / parser correctness | `packages/providers/src/index.js:21-52`: the original SSE parser searched only for `\n\n` separators, failing on conventional `\r\n\r\n`, and buffered arbitrary-length unterminated events. An untrusted provider endpoint could drive memory exhaustion or prevent rendering. | Handle CRLF/LF boundaries split across chunks, reject SSE events or pending buffers above 128 KiB. Tests: `SSE accepts CRLF line endings split across network chunks` and `SSE rejects unbounded buffered events`. |
| Medium | A05 Resource exhaustion | `packages/providers/src/index.js:113-138`: the Ollama NDJSON adapter previously accumulated an unlimited line before parsing. | Limit each NDJSON line and pending buffer to 128 KiB. Test: `Ollama refuses oversized unterminated NDJSON lines`. |
| Medium | A02 Sensitive-data exposure | `packages/providers/src/index.js:96`: Gemini API key was placed in a URL query, increasing exposure to HTTP request logs and traces. | Moved key into `x-goog-api-key` header, matching [Google's public Gemini API REST guidance](https://ai.google.dev/gemini-api/docs/get-started). Test asserts absence of `key` query parameter and presence of header. |
| Medium | A04 Unsafe state transition | `packages/runtime/src/index.js:84-99`: failed keyed-region patch invoked disposal callback before input validation completed, causing observable side effects even though the patch failed. | Defer disposal until replacement validation succeeds and the new tree commits. Test: `a rejected region patch has no cleanup side effects`. |
| Low | A04 Update lifecycle | `packages/react/src/index.js:7,70,91`: new empty default schema/action objects each React render could retrigger `OpenUIStream` effects and provider consumption. | Stable frozen shared defaults. Needs a real browser mounting/re-render test before claiming resolved across lifecycle scenarios. |

## Controls examined

- **A01 Broken Access Control:** Host actions are named and explicitly allowlisted in the compiler/runtime. The host retains responsibility for authorization inside each action handler. No user/tenant authentication system exists in this library.
- **A02 Cryptographic Failures:** No credential storage or cryptographic implementation in the core. Gemini key URL exposure fixed. Production secret management in consumers not examined.
- **A03 Injection:** Parser/validator disallow arbitrary model-supplied JavaScript, constructors, global names and computed property calls; React renders text through ordinary element creation rather than HTML injection sinks. Browser execution security requires further independent testing.
- **A04 Insecure Design:** Keyed runtime state, pending parse semantics, and action payload sanitization reviewed. Failed-patch disposal fixed; concurrent streaming sessions remain a known design gap.
- **A05 Security Misconfiguration:** Local playground CSP inspected by unit test; actual browser CSP enforcement has **not** been tested. Provider buffer caps added.
- **A06 Vulnerable Components:** `npm audit --audit-level=high` is part of CI and local checks. This does not prove zero reachable vulnerabilities.
- **A07 Identification and Authentication Failures:** Not applicable to framework internals; actual application auth is external and not examined.
- **A08 Software and Data Integrity Failures:** npm pack consumer smoke exists, SHA-256 draft-release archive process configured. Dependency provenance/signing and package-publication workflow remain unverified.
- **A09 Security Logging and Monitoring Failures:** Framework does not implement a central audit-log facility; consumers must log denied privileged actions. Not verified in deployed apps.
- **A10 SSRF:** Provider endpoints are host-configured, HTTPS-enforced for remote hosts, and Ollama HTTP is limited to loopback. No generic resource URL resolver exists; embedding applications and future host resource resolvers require review.

## Residual release blockers

1. **Independent security reviewer unavailable:** do not mark Phase 6 complete or a stable release approved.
2. No real browser E2E/CSP enforcement tests or mobile/desktop accessibility audit.
3. Streaming does not render nested incomplete components and concurrent-stream state isolation is incomplete.
4. Live provider contract/security validation against actual accounts has not run; mocked fixtures only.
5. Public API stability, resource schema/isolation, hosted origin policy, and npm scope ownership are pending.

## Current decision

An **unpublished draft pre-alpha release** may be prepared for inspection after tests, SDK consumer smoke, typecheck, build, and audit pass. **Do not publish to npm, merge solely on this self-review, or label the project stable** until independent review and the outstanding release checklist are satisfied.
