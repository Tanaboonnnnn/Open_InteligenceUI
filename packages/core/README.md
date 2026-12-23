# Open_InteligenceUI Core

Provider-agnostic, renderer-neutral entry point for the **Open_InteligenceUI** framework. It re-exports the parser, compiler, expression interpreter, runtime, renderer contract, and streaming orchestration.

```js
import { compileDocument, OpenUIRuntime } from '@open-inteligenceui/core';
```

React is **not** a dependency of this package. Use `@open-inteligenceui/react` only in applications that need React rendering. The playground is not included in any SDK package.

This is pre-alpha source packaging; npm public publication and stable protocol guarantees have not occurred.
