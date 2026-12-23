import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { ResourceResolver, OpenUIRuntime, compileDocument, PROTOCOL_VERSION } from '@open-inteligenceui/core';
import * as ui from '../src/entry.js';

const ref = id => ({ kind: 'resource', id });
async function withDom(fn) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>');
  const old = { window: globalThis.window, document: globalThis.document, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = dom.window.document.getElementById('root');
  // React 19 lets a host collect expected boundary errors instead of logging
  // them to the development console.
  const caught = [];
  const root = createRoot(container, { onCaughtError: () => {} });
  try { await fn(root, container, caught); }
  finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [key, value] of Object.entries(old)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; }
  }
}

function ResourceView({ resolver, reference }) {
  const state = ui.useOpenUIResource(resolver, reference);
  return React.createElement('p', null, state.status === 'ready' ? state.value.label : state.status);
}

test('resource hook aborts old id, masks stale results, and ignores an uncooperative late resolver', async () => withDom(async (root, container) => {
  let release, oldSignal, calls = 0;
  const resolver = new ResourceResolver({ maxConcurrent: 2, handlers: {
    old: ({ signal }) => { calls++; oldSignal = signal; return new Promise(resolve => { release = resolve; }); },
    fresh: () => { calls++; return { label: 'Fresh' }; },
  } });
  await act(async () => root.render(React.createElement(ResourceView, { resolver, reference: ref('old') })));
  assert.equal(container.textContent, 'pending');
  await act(async () => root.render(React.createElement(ResourceView, { resolver, reference: ref('fresh') })));
  assert.equal(container.textContent, 'Fresh');
  assert.equal(oldSignal.aborted, true);
  await act(async () => { release({ label: 'Late old' }); await Promise.resolve(); });
  assert.equal(container.textContent, 'Fresh');
  await act(async () => root.render(React.createElement(ResourceView, { resolver, reference: null })));
  assert.equal(container.textContent, 'idle');
  assert.equal(calls, 2);
}));

test('resource hook StrictMode replay and equal-id rerender do not duplicate a handler', async () => withDom(async (root, container) => {
  let calls = 0;
  const resolver = new ResourceResolver({ handlers: { avatar: () => { calls++; return { label: 'Ready' }; } } });
  const app = () => React.createElement(React.StrictMode, null, React.createElement(ResourceView, { resolver, reference: ref('avatar') }));
  await act(async () => root.render(app()));
  assert.equal(container.textContent, 'Ready');
  assert.equal(calls, 1);
  await act(async () => root.render(app()));
  assert.equal(calls, 1);
}));

test('unmount aborts the resolver and SSR never invokes a handler', async () => withDom(async (root, container) => {
  let signal, release, calls = 0;
  const resolver = new ResourceResolver({ handlers: { avatar: info => { calls++; signal = info.signal; return new Promise(resolve => { release = resolve; }); } } });
  assert.match(renderToStaticMarkup(React.createElement(ResourceView, { resolver, reference: ref('avatar') })), /pending/);
  assert.equal(calls, 0);
  await act(async () => root.render(React.createElement(ResourceView, { resolver, reference: ref('avatar') })));
  assert.equal(container.textContent, 'pending');
  await act(async () => root.unmount());
  assert.equal(signal.aborted, true);
  release({ label: 'late' });
  await Promise.resolve();
  assert.equal(container.textContent, '');
  assert.equal(calls, 1);
}));

test('a failed resource is not retried automatically', async () => withDom(async (root, container) => {
  let calls = 0;
  const resolver = new ResourceResolver({ handlers: { avatar: () => { calls++; throw Error('private'); } } });
  const app = () => React.createElement(ResourceView, { resolver, reference: ref('avatar') });
  await act(async () => root.render(app()));
  assert.equal(container.textContent, 'error');
  await act(async () => root.render(app()));
  assert.equal(calls, 1);
}));

test('trusted child render error falls back, cleans scoped region, and recovers on new source', async () => withDom(async (root, container, caught) => {
  const runtime = new OpenUIRuntime(), other = Symbol();
  const schemas = { Good: { props: ['key'] }, Broken: { props: ['key'] } };
  const components = { Good: 'section', Broken: () => { throw Error('broken host component'); } };
  runtime.applyRegion(other, compileDocument('<Good key="other"/>', { components: schemas }).instructions);
  const app = source => React.createElement(ui.OpenUIProvider, { runtime, components },
    React.createElement(ui.OpenUI, { source, componentSchemas: schemas, onError: error => caught.push(error), fallback: React.createElement('p', null, 'Fallback') }));
  await act(async () => root.render(app('<Good key="mine">Live</Good>')));
  assert.equal(container.textContent, 'Live');
  assert.equal(runtime.tree.length, 2);
  await act(async () => root.render(app('<Broken key="mine"/>')));
  assert.equal(container.textContent, 'Fallback');
  assert.equal(runtime.tree.length, 1);
  assert.equal(runtime.tree[0].key, 'other');
  assert.ok(caught.length >= 1);
  await act(async () => root.render(app('<Good key="mine">Recovered</Good>')));
  assert.equal(container.textContent, 'Recovered');
  assert.equal(runtime.tree.length, 2);
}));

test('region stream boundary aborts its blocked source and clears only its owner', async () => withDom(async (root, container) => {
  const runtime = new OpenUIRuntime(), other = Symbol();
  const schemas = { Good: { props: ['key'] }, Broken: { props: ['key'] } };
  const components = { Good: 'p', Broken: () => { throw Error('broken stream child'); } };
  runtime.applyRegion(other, compileDocument('<Good key="other"/>', { components: schemas }).instructions);
  let signal, returned = 0, release;
  const source = ({ signal: input }) => { signal = input; return { [Symbol.asyncIterator]() {
    let first = true;
    return { next() { if (first) { first = false; return Promise.resolve({ done: false, value: { version: PROTOCOL_VERSION, seq: 1, op: 'replace', source: '<Broken key="mine"/>' } }); }
      return new Promise(resolve => { release = resolve; }); },
      return() { returned++; return Promise.resolve({ done: true }); } };
  } }; };
  await act(async () => root.render(React.createElement(ui.OpenUIProvider, { runtime, components },
    React.createElement(ui.OpenUIRegionStream, { source, componentSchemas: schemas, fallback: React.createElement('p', null, 'Stream fallback') }))));
  assert.equal(container.textContent, 'Stream fallback');
  assert.equal(signal.aborted, true);
  assert.equal(runtime.tree.length, 1);
  assert.equal(runtime.tree[0].key, 'other');
  if (release) release({ done: false, value: { version: PROTOCOL_VERSION, seq: 2, op: 'replace', source: '<Good key="late"/>' } });
  await Promise.resolve();
  assert.equal(runtime.tree.length, 1);
  assert.equal(returned, 1);
}));

test('raw and progressive stream child errors unmount scoped runtime regions', async () => withDom(async (root, container) => {
  const runtime = new OpenUIRuntime(), other = Symbol();
  const schemas = { Good: { props: ['key'] }, Broken: { props: ['key'] } };
  const components = { Good: 'p', Broken: () => { throw Error('broken child'); } };
  runtime.applyRegion(other, compileDocument('<Good key="other"/>', { components: schemas }).instructions);
  for (const [index, Binding] of [ui.OpenUIStream, ui.OpenUIProgressiveStream].entries()) {
    const source = () => (async function* () { yield '<Broken key="mine"/>'; })();
    await act(async () => root.render(React.createElement(ui.OpenUIProvider, { runtime, components },
      React.createElement(Binding, { key: index, source, componentSchemas: schemas, fallback: React.createElement('p', null, 'Failed') }))));
    assert.equal(container.textContent, 'Failed');
    assert.equal(runtime.tree.length, 1);
    assert.equal(runtime.tree[0].key, 'other');
  }
}));

test('fallback updates do not retry a failed child unless the host changes resetKey', async () => withDom(async (root, container, caught) => {
  const runtime = new OpenUIRuntime();
  const components = { Broken: () => { throw Error('failed'); } };
  const schemas = { Broken: { props: [] } };
  const app = (fallback, resetKey) => React.createElement(ui.OpenUIProvider, { runtime, components },
    React.createElement(ui.OpenUI, { source: '<Broken/>', componentSchemas: schemas, resetKey, onError: error => caught.push(error),
      fallback: React.createElement('p', null, fallback) }));
  await act(async () => root.render(app('First', 0)));
  assert.equal(container.textContent, 'First');
  const attempts = caught.length;
  await act(async () => root.render(app('Updated fallback', 0)));
  assert.equal(container.textContent, 'Updated fallback');
  assert.equal(caught.length, attempts);
  await act(async () => root.render(app('Retry fallback', 1)));
  assert.equal(container.textContent, 'Retry fallback');
  assert.ok(caught.length > attempts);
  assert.deepEqual(runtime.tree, []);
}));

test('switching back to a resource id starts a new request without exposing cached stale value', async () => withDom(async (root, container) => {
  let calls = 0, release;
  const resolver = new ResourceResolver({ handlers: {
    a: () => { calls++; return calls === 1 ? { label: 'Old A' } : new Promise(resolve => { release = resolve; }); },
    b: () => ({ label: 'B' }),
  } });
  const app = id => React.createElement(ResourceView, { resolver, reference: ref(id) });
  await act(async () => root.render(app('a')));
  assert.equal(container.textContent, 'Old A');
  await act(async () => root.render(app('b')));
  assert.equal(container.textContent, 'B');
  await act(async () => root.render(app('a')));
  assert.equal(container.textContent, 'pending');
  await act(async () => release({ label: 'New A' }));
  assert.equal(container.textContent, 'New A');
  assert.equal(calls, 2);
}));

test('stream renderer expression failure uses boundary cleanup, not a stale hidden region', async () => withDom(async (root, container) => {
  const runtime = new OpenUIRuntime(); let signal, returned = 0;
  const source = ({ signal: input }) => { signal = input; return { [Symbol.asyncIterator]() {
    let first = true;
    return { next() { if (first) { first = false; return Promise.resolve({ done: false, value: '<Text>{missing + 1}</Text>' }); }
      return new Promise(() => {}); },
      return() { returned++; return Promise.resolve({ done: true }); } };
  } }; };
  await act(async () => root.render(React.createElement(ui.OpenUIProvider, { runtime, components: { Text: 'p' } },
    React.createElement(ui.OpenUIStream, { source, componentSchemas: { Text: { props: [] } }, fallback: React.createElement('p', null, 'Expression fallback') }))));
  assert.equal(container.textContent, 'Expression fallback');
  assert.equal(signal.aborted, true);
  assert.equal(returned, 1);
  assert.deepEqual(runtime.tree, []);
}));
