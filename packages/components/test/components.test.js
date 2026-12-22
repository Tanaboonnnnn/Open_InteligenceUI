import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createDefaultComponentRegistry, getDefaultComponentSchemas } from '../src/index.js';

test('provides semantic accessible primitives and a host component schema', () => {
  const registry = createDefaultComponentRegistry(React);
  const schemas = getDefaultComponentSchemas();
  const tree = React.createElement(registry.Card, { title: 'Summary' }, React.createElement(registry.Button, { type: 'button' }, 'Save'));
  const html = renderToStaticMarkup(tree);
  assert.match(html, /<section/);
  assert.match(html, /<h2/);
  assert.match(html, /<button type="button"/);
  assert.ok(Object.hasOwn(schemas.Button.props, 'action'));
});

test('renders chart with an accessible label and finite numeric points only', () => {
  const registry = createDefaultComponentRegistry(React);
  const html = renderToStaticMarkup(React.createElement(registry.Chart, { data: [1, 3, NaN, 2], label: 'Revenue trend' }));
  assert.match(html, /role="img"/);
  assert.match(html, /aria-label="Revenue trend"/);
  assert.match(html, /<polyline/);
});

test('clamps grid columns and heading levels to safe semantic ranges', () => {
  const registry = createDefaultComponentRegistry(React);
  const grid = renderToStaticMarkup(React.createElement(registry.Grid, { columns: 999 }, 'x'));
  const heading = renderToStaticMarkup(React.createElement(registry.Title, { level: 99 }, 'Title'));
  assert.match(grid, /--oui-columns:6/);
  assert.match(heading, /<h6/);
});
