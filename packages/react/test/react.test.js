import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createReactRenderer, createOpenUIReactBindings } from '../src/index.js';
import { OpenUIRuntime } from '@open-inteligenceui/runtime';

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

test('SSR rejects oversized or duplicate-key documents before rendering', () => {
  const { OpenUIProvider, OpenUI } = createOpenUIReactBindings(React);
  for (const [source, runtime, expected] of [
    ['<Card /><Card />', new OpenUIRuntime({ limits: { maxNodes: 1 } }), 'error'],
    ['<Card key="duplicate" /><Card key="duplicate" />', new OpenUIRuntime(), 'error'],
  ]) {
    const markup = renderToStaticMarkup(React.createElement(OpenUIProvider, { runtime, components: { Card: 'section' } },
      React.createElement(OpenUI, { source, componentSchemas: { Card: { props: ['key'] } }, fallback: React.createElement('p', null, expected) })));
    assert.equal(markup, '<p>error</p>');
    assert.deepEqual(runtime.tree, []);
  }
});

test('SSR owner-scoped policy permits independent sibling documents within per-document limits', () => {
  const { OpenUIProvider, OpenUI } = createOpenUIReactBindings(React);
  const runtime = new OpenUIRuntime({ limits: { maxNodes: 1 } });
  const schemas = { Card: { props: ['key', 'title'] } };
  const markup = renderToStaticMarkup(React.createElement(OpenUIProvider, { runtime, components: { Card: 'section' } },
    React.createElement(React.Fragment, null,
      React.createElement(OpenUI, { source: '<Card key="shared" title="first" />', componentSchemas: schemas }),
      React.createElement(OpenUI, { source: '<Card key="shared" title="second" />', componentSchemas: schemas }))));
  assert.match(markup, /title="first"/);
  assert.match(markup, /title="second"/);
  assert.deepEqual(runtime.tree, [], 'render-phase preflight must not mutate the runtime');
});

test('SSR renderer expression errors use fallback instead of throwing', () => {
  const { OpenUIProvider, OpenUI } = createOpenUIReactBindings(React);
  const markup = renderToStaticMarkup(React.createElement(OpenUIProvider, { runtime: new OpenUIRuntime(), components: { Text: 'span' } },
    React.createElement(OpenUI, { source: '<Text>{missing + 1}</Text>', componentSchemas: { Text: { props: [] } }, fallback: React.createElement('p', null, 'fallback') })));
  assert.equal(markup, '<p>fallback</p>');
});

test('action event values retain finite numeric primitives', async () => {
  let input;
  const runtime = new OpenUIRuntime({ actions: { save: value => { input = value; } } });
  const [element] = createReactRenderer({ React, runtime, components: { Button: 'button' } }).render([
    { op: 'component', name: 'Button', key: 'save', props: { action: 'save' }, children: [] },
  ]);
  await element.props.onClick({ currentTarget: { value: 7 } });
  assert.deepEqual({ ...input }, { key: 'save', value: 7 });
});

function createClientHookHarness(runtime) {
  const slots = [];
  let cursor = 0;
  let pendingEffects = [];
  const same = (a, b) => a?.length === b?.length && a.every((value, index) => Object.is(value, b[index]));
  const fakeReact = {
    createElement: React.createElement, Fragment: React.Fragment, createContext: () => ({}),
    useContext: () => ({ runtime, components: { Card: 'section' }, data: {} }),
    useMemo(factory, deps) {
      const slot = cursor++; const old = slots[slot];
      if (old && same(old.deps, deps)) return old.value;
      const value = factory(); slots[slot] = { deps: [...deps], value }; return value;
    },
    useState(initial) {
      const slot = cursor++;
      if (!slots[slot]) slots[slot] = { value: initial };
      return [slots[slot].value, value => { slots[slot].value = value; }];
    },
    useEffect(effect, deps) {
      const slot = cursor++; const old = slots[slot];
      if (old && same(old.deps, deps)) return;
      pendingEffects.push(() => { old?.cleanup?.(); slots[slot] = { deps: [...deps], cleanup: effect() }; });
    },
  };
  const { OpenUI } = createOpenUIReactBindings(fakeReact);
  return {
    render(source) {
      cursor = 0; pendingEffects = [];
      const element = OpenUI({ source, componentSchemas: { Card: { props: ['key'] } }, fallback: React.createElement('p', null, 'fallback') });
      for (const run of pendingEffects) run();
      return renderToStaticMarkup(element);
    },
    unmount() { for (const slot of [...slots].reverse()) slot?.cleanup?.(); },
  };
}

test('client hook harness preserves sibling owners through replacement, pending/error and unmount', () => {
  const disposed = [];
  const runtime = new OpenUIRuntime({ onDispose: node => disposed.push(node.key) });
  const first = createClientHookHarness(runtime);
  const second = createClientHookHarness(runtime);
  assert.equal(first.render('<Card key="a" />'), '<section></section>');
  assert.equal(second.render('<Card key="b" />'), '<section></section>');
  assert.deepEqual(runtime.tree.map(node => node.key), ['a', 'b']);
  runtime.setState('a', 'open', true);
  second.render('<Card key="c" />');
  assert.deepEqual(runtime.tree.map(node => node.key), ['a', 'c']);
  assert.equal(runtime.getState('a', 'open', false), true);
  assert.deepEqual(disposed, ['b']);
  assert.equal(second.render('<Card'), '<p>fallback</p>');
  assert.deepEqual(runtime.tree.map(node => node.key), ['a']);
  assert.equal(second.render('<Unknown />'), '<p>fallback</p>');
  assert.deepEqual(runtime.tree.map(node => node.key), ['a']);
  assert.equal(second.render('<Card key="unused">{missing + 1}</Card>'), '<p>fallback</p>');
  assert.deepEqual(runtime.tree.map(node => node.key), ['a']);
  first.unmount(); second.unmount();
  assert.deepEqual(runtime.tree, []);
  assert.deepEqual(disposed, ['b', 'c', 'a']);
});
