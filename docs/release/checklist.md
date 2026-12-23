# Release Checklist

The manual workflow creates an **unpublished draft prerelease** containing a source archive, eight installable npm package tarballs bundled together, a playground build archive, and SHA-256 checksums. These artifacts are tied to the exact reviewed commit. It does not publish npm packages or declare a stable version.

## Required before stable 1.0

- [ ] Freeze protocol grammar, version envelope, error codes, and compatibility policy.
- [ ] Complete incremental parsing and partial-region patch semantics, including nested open components.
- [ ] Complete React streaming lifecycle, cancellation, error boundaries, and state preservation under concurrent updates.
- [ ] Complete component documentation and accessibility verification.
- [ ] Verify OpenAI-compatible, Anthropic, Gemini, and local-provider contracts against current official fixtures or live test accounts; distinguish untested integrations.
- [ ] Complete browser E2E and mobile/desktop responsive tests.
- [ ] Complete adversarial tests for XSS, action abuse, resource abuse, data exfiltration, parser fuzzing, and resource exhaustion.
- [ ] Complete CSP/browser isolation review and independent security review; document residual risks.
- [ ] Benchmark parser, compiler, runtime, streaming, and browser rendering on reproducible environments; investigate 1,000-node costs.
- [ ] Verify dependency and license compatibility and configure dependency update/security alerts.
- [x] Define eight independent ESM package export maps with npm workspaces and a packed consumer smoke test.
- [ ] Confirm npm scope ownership and obtain separate approval for publishing; no package is public on npm yet.
- [x] Validate clean install, tests, production build, package exports/types, and a fresh local tarball consumer.
- [ ] Review README, getting started, protocol, API, migration, security, contributing, and changelog documentation.
- [ ] Obtain maintainer approval for stable release and publish a signed/verified release if signing is configured.

## Current release tooling

`.github/workflows/ci.yml` runs tests and the playground build on Node 20/22/24, the microbenchmark on Node 24, and the separate packed SDK consumer smoke test. `.github/workflows/draft-release.yml` is manually dispatched and creates a draft only after audit, tests, types, external-consumer smoke, and build succeed.
