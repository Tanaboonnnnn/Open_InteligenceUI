# Contributing

Thanks for contributing. Until the first implementation release, treat the protocol and security documents as design contracts rather than promises of implemented behavior.

## Before opening a pull request

1. Open an issue for protocol or public API changes.
2. Include tests for behavior changes and regression cases for bugs.
3. Never weaken validation or security controls merely to make a fixture pass.
4. Run formatting, type checks, unit tests, and relevant integration tests.
5. Document compatibility and migration implications.

## Security-sensitive changes

Do not add arbitrary JavaScript execution, unrestricted host callbacks, model-controlled URLs, or dynamic imports. Report vulnerabilities privately using the process in `SECURITY.md`.