# Parser package

Current implementation: a dependency-free JSX-like document parser that produces source-spanned nodes and preserves expression bodies as inert strings. It never evaluates expressions.

## Current limitations

- Parsing is whole-document, not yet incremental across chunks. Incomplete input returns `pending` and withholds the partial tree.
- Markdown/JSX mixed parsing is not implemented yet; plain text is represented as text nodes.
- Expression grammar is not validated here. The compiler must reject unsafe expressions before interpretation.
- Component registry and property schemas are compiler responsibilities and are not yet connected.

Run tests from the repository root with `node --test packages/parser/test/parser.test.js`.
