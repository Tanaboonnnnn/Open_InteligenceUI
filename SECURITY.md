# Security Policy

## Status

OpenUI Runtime is pre-alpha. Its model-output execution and isolation design has not yet undergone an independent security audit. Do not treat it as a hardened sandbox or use it with sensitive host capabilities in production.

## Reporting

Please do not publish exploitable vulnerabilities in public issues. Contact the repository owner privately through GitHub to coordinate investigation and remediation.

## Security invariants

- Model output is untrusted data, never trusted application code.
- The default execution model is AST interpretation, not JavaScript evaluation.
- Components, properties, expression nodes, resources, and host actions are allowlisted.
- No ambient DOM, filesystem, environment, module-loader, or network capability is exposed.
- Host actions require explicit host-side capability grants and argument validation.
- Resource loading is delegated to a host resolver with origin policy, cancellation, limits, and deduplication.
- A Web Worker is not considered a security boundary by itself.
- The bundled playground ships a restrictive Content Security Policy without `unsafe-eval`; embedding applications should define their own CSP and preserve equivalent restrictions.

## Supported versions

No stable versions are available yet. Security fixes will be documented in the changelog after a release process is established.
