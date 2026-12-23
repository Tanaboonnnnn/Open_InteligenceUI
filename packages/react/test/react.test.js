import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createReactRenderer, createOpenUIReactBindings } from '../src/index.js';

test('renders text and registered components through React escaping', () => {
  const renderer = createReactRenderer({ React, components: { Text: 'span', Card: 'section' } });
  const tree = renderer.render([{ op: 'component', name: 'Card', props: {}, children: [{ op: 'text', value: '<script>' }, { op: 'component', name: 'Text', props: {}, children: [{ op: 'text', value: 'safe' }] }] }]);
  assert.equal(renderToStaticMarkup(tree[0]), '<section>&lt;script&gt;<span>safe</span></section>');
});

test('evaluates compiled expressions only against supplied host data', () => {
  const renderer = createReactRenderer({ React, components: { Text: 'span' }, data: { user: { name: 'Tian' } } });
  const tree = renderer.render([{ op: 'component', name: 'Text', props: { children: undefined }, children: [{ op: 'expression', expression: { type: 'Member', object: { type: 'Identifier', name: 'user' }, property: 'name' } }] }]);
  assert.equal(renderToStaticMarkup(tree[0]), '<span>Tian</span>');
});

test('routes model-declared action identifiers through the host runtime', async () => {
  let called;
  const runtime = { dispatch: async (action, input) => { called = { action, input }; } };
  const renderer = createReactRenderer({ React, components: { Button: 'button' }, runtime });
  const tree = renderer.render([{ op: 'component', name: 'Button', key: 'save', props: { action: 'save-profile' }, children: [{ op: 'text', value: 'Save' }] }]);
  await tree[0].props.onClick({ currentTarget: { value: 'ok' } });
  assert.deepEqual(called, { action: 'save-profile', input: { key: 'save', value: 'ok' } });
});

test('dispatches an action safely when the model omits optional key and button value', async () => {
  const { OpenUIRuntime } = await import('@open-inteligenceui/runtime');
  let payload;
  const runtime = new OpenUIRuntime({ actions: { refresh: data => { payload = data; } } });
  const renderer = createReactRenderer({ React, components: { Button: 'button' }, runtime });
  const elements = renderer.render([{ op: 'component', name: 'Button', props: { action: 'refresh' }, children: [{ op: 'text', value: 'Refresh' }] }]);
  await elements[0].props.onClick({ currentTarget: {} });
  assert.deepEqual({ ...payload }, {});
});

test('rejects unknown components rather than falling back to arbitrary tags', () => {
  const renderer = createReactRenderer({ React, components: {} });
  assert.throws(() => renderer.render([{ op: 'component', name: 'script', props: {}, children: [] }]), /not registered/);
});

test('does not resolve inherited component registry properties', () => {
  const components = Object.create({ Text: 'span' });
  const renderer = createReactRenderer({ React, components });
  assert.throws(() => renderer.render([{ op: 'component', name: 'Text', props: {}, children: [] }]), /not registered/);
});

test('does not invoke getters when rendering object expression results', () => {
  let invoked = false;
  const user = Object.defineProperty({}, 'secret', { enumerable: true, get() { invoked = true; return 'nope'; } });
  const renderer = createReactRenderer({ React, components: { Text: 'span' }, data: { user } });
  const instructions = [{ op: 'component', name: 'Text', props: {}, children: [{ op: 'expression', expression: { type: 'Identifier', name: 'user' } }] }];
  assert.throws(() => renderer.render(instructions), /Accessor expression data/);
  assert.equal(invoked, false);
});

test('provides React provider/stream bindings and enforces provider context', () => {
  const bindings = createOpenUIReactBindings(React);
  assert.equal(typeof bindings.OpenUIProvider, 'function');
  assert.equal(typeof bindings.OpenUIStream, 'function');
  assert.equal(typeof bindings.useOpenUIRuntime, 'function');
  assert.throws(() => renderToStaticMarkup(React.createElement(bindings.OpenUIStream, { provider: {}, messages: [] })), /inside OpenUIProvider/);
  const runtime = { apply: nodes => nodes, dispatch: async () => {} };
  const markup = renderToStaticMarkup(React.createElement(bindings.OpenUIProvider, { runtime, components: {} }, React.createElement('span', null, 'ready')));
  assert.equal(markup, '<span>ready</span>');
});
