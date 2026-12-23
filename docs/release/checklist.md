# Release Checklist

The manual workflow creates an **unpublished draft prerelease** containing a source archive, eight installable npm package tarballs bundled together, a playground build archive, and SHA-256 checksums. These artifacts are tied to the exact reviewed commit. It does not publish npm packages or declare a stable version.

## Required before stable 1.0

- [ ] Freeze protocol grammar, version envelope, error codes, and compatibility policy.
- [ ] Complete incremental parsing and partial-region patch semantics, including nested open components.
- [ ] Complete React streaming lifecycle, cancellation, error boundaries, and state preservation under concurrent updates.
- [ ] Complete component documentation and accessibility verification.
- [ ] Verify host-supplied text streams and cancellation in real browser integrations; model transport and credentials are outside SDK scope.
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

## Candidate verification notes (pre-alpha, not stable approval)

- Local Node 24 candidate suite, TypeScript, production playground build,
  browser-fixture build, packed consumer and isolated headless consumer:
  verified. The browser fixture build is not a real-browser result.
- The optional Chromium integration workflow checks desktop/mobile state,
  nested inert preview, resource cancellation, render boundary, scope and CSP. Obtain actual CI results
  for the exact commit before claiming browser verification.
- Focused defensive review and synthetic adversarial regressions cover
  expression and payload bounds, scoped streams, resource grants and
  renderer data normalization. Trusted-host component/handler policies and
  real-browser egress remain part of the security review.
- Local dependency audit reported zero vulnerabilities. Installed external
  dependency manifests were inspected; runtime SDK dependencies are workspace
  MIT packages plus React as a peer of the optional adapters. Build/test-only
  dependencies include permissive licenses and MPL-2.0 Lightning CSS tooling.
  This metadata inventory is not a legal license-compliance certification;
  verify distribution notices and dependency update policy before stable.
- Compatibility freeze, browser verification of resource lifecycle and renderer
  error boundaries (local mounted tests exist), full browser verification, independent production audit,
  npm publication rights and maintainer release approval remain open.

The optional `npm run test:compat:react18` was also exercised in an isolated
packed consumer using React 18.3.1/ReactDOM 18.3.1: all 17 mounted region,
progressive, resource and boundary tests passed locally on Node 24. The SDK
workspace test suite uses React 19.3.1. Node 20/22 and actual Chromium results
must still come from the candidate's CI; jsdom is not a browser-security test.
