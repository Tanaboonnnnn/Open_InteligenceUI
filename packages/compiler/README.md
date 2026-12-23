# Compiler package

The initial compiler validates parser output against a host-owned component registry and action allowlist. It creates serializable instruction objects and parses expression strings into a restricted AST. It does not generate or execute JavaScript.

## Expression subset

Supports primitive literals, explicit data identifiers, safe dotted property reads, unary `!`/`+`/`-`, arithmetic, comparisons, logical/nullish operators, and conditional expressions. Function calls, computed property access, globals, prototype traversal, and parenthesized expressions are rejected in draft 0.1.

Expression data must be plain objects (or arrays), own data properties only; accessors and custom prototypes are rejected to avoid invoking attacker-controlled getters.

Run tests with `node --test packages/compiler/test/*.test.js`.

## Limitations

Component schemas support either a property-name allowlist or typed property definitions (`string`, `number`, `boolean`, `null`, `expression`, `any`, `resource`) with required, enum, min/max, and string-length constraints. Non-literal expressions are rejected for schemas that require a concrete primitive type; statically literal expressions are validated at compile time. A resource schema accepts only a literal opaque id (1–128 ASCII letters/digits/dot/underscore/hyphen, starting with a letter or digit) from the host `resources` allowlist and compiles an inert reference. It does not fetch. Full incremental compilation and runtime instruction versioning remain future work.
