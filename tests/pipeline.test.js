import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { compileDocument } from '../packages/compiler/src/index.js';
import { OpenUIRuntime } from '../packages/runtime/src/index.js';
import { createReactRenderer } from '../packages/react/src/index.js';

test('runs a complete model-markup to React pipeline without a model API', () => {
  const source = '<Card title="Summary" key="summary"><Text>{user.name}</Text></Card>';
  const compiled = compileDocument(source, {
    components: { Card: { props: ['title', 'key'] }, Text: { props: [] } },
  });
  const runtime = new OpenUIRuntime();
  const instructions = runtime.apply(compiled.instructions);
  const renderer = createReactRenderer({ React, components: { Card: 'section', Text: 'span' }, runtime, data: { user: { name: 'Tian' } } });
  const markup = renderToStaticMarkup(React.createElement(React.Fragment, null, ...renderer.render(instructions)));
  assert.equal(markup, '<section title="Summary"><span>Tian</span></section>');
});
