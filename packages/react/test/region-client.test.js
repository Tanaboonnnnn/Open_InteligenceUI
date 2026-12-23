import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { compileDocument, OpenUIRuntime, PROTOCOL_VERSION } from '@open-inteligenceui/core';
import * as bindings from '../src/entry.js';

const schema = { Counter: { props: ['key', 'label'] } };
const replace = (seq, label) => ({ version: PROTOCOL_VERSION, seq, op: 'replace', source: `<Counter key="stable" label="${label}" />` });
const patch = (seq, label) => ({ version: PROTOCOL_VERSION, seq, op: 'patch', key: 'stable', source: `<Counter key="stable" label="${label}" />` });
const Counter = ({ label }) => { const [count, setCount] = React.useState(0); return React.createElement('button', { onClick: () => setCount(n => n + 1) }, `${label}:${count}`); };
const components = { Counter };
const app = (runtime, props, strict = false) => {
  const content = React.createElement(bindings.OpenUIProvider, { runtime, components },
    React.createElement(bindings.OpenUIRegionStream, { componentSchemas: schema, ...props }));
  return strict ? React.createElement(React.StrictMode, null, content) : content;
};

async function withDom(fn) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>');
  const saved = { window: globalThis.window, document: globalThis.document, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const element = dom.window.document.getElementById('root');
  const root = createRoot(element);
  try { await fn(root, element); }
  finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; }
  }
}

test('mounted region stream preserves React state and renders only its own owner', async () => withDom(async (root, element) => {
  const runtime = new OpenUIRuntime(), unrelated = Symbol();
  runtime.applyRegion(unrelated, compileDocument('<Counter key="stable" label="Unrelated" />', { components: schema }).instructions);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const source = () => (async function* () { yield replace(1, 'Before'); await gate; yield patch(2, 'After'); })();
  const updates = [];
  const onUpdate = update => updates.push([update.seq, update.tree.length]);
  await act(async () => { root.render(app(runtime, { source, onUpdate })); });
  assert.equal(element.textContent, 'Before:0');
  assert.equal(runtime.tree.length, 2);
  await act(async () => element.querySelector('button').click());
  assert.equal(element.textContent, 'Before:1');
  await act(async () => { release(); await Promise.resolve(); });
  assert.equal(element.textContent, 'After:1');
  assert.deepEqual(updates, [[1, 1], [2, 1]]);
  assert.equal(runtime.getRegionTree(unrelated)[0].props.label, 'Unrelated');
  await act(async () => root.unmount());
  assert.equal(runtime.tree.length, 1);
}));

test('unmount cancels a blocked region update before it can mutate or render', async () => withDom(async (root, element) => {
  const runtime = new OpenUIRuntime(), other = Symbol();
  runtime.applyRegion(other, compileDocument('<Counter key="stable" label="Other" />', { components: schema }).instructions);
  let release, returned = 0;
  const source = () => ({ [Symbol.asyncIterator]() { let first = true; return {
    next() { if (first) { first = false; return Promise.resolve({ done: false, value: replace(1, 'First') }); }
      return new Promise(resolve => { release = resolve; }); },
    return() { returned++; return Promise.resolve({ done: true }); },
  }; } });
  await act(async () => root.render(app(runtime, { source })));
  assert.equal(element.textContent, 'First:0');
  assert.equal(typeof release, 'function');
  await act(async () => root.unmount());
  release({ done: false, value: patch(2, 'Late') });
  await Promise.resolve(); await Promise.resolve();
  assert.equal(element.textContent, '');
  assert.equal(runtime.tree.length, 1);
  assert.equal(runtime.tree[0].props.label, 'Other');
  assert.equal(returned, 1);
}));

test('StrictMode replays fresh region subscriptions without stale owner lease or duplicate rendering', async () => withDom(async (root, element) => {
  const runtime = new OpenUIRuntime();
  const failures = []; let subscriptions = 0;
  const source = () => { subscriptions++; return (async function* () { yield replace(1, 'Ready'); })(); };
  await act(async () => root.render(app(runtime, { source, onError: error => failures.push(error) }, true)));
  assert.ok(subscriptions >= 2);
  assert.equal(element.textContent, 'Ready:0');
  assert.equal(runtime.tree.length, 1);
  assert.deepEqual(failures, []);
  await act(async () => root.unmount());
  assert.deepEqual(runtime.tree, []);
}));

test('bad source fails closed; pre-aborted factory is not invoked', async () => withDom(async (root, element) => {
  const runtime = new OpenUIRuntime(), controller = new AbortController();
  controller.abort(); let called = 0;
  const source = () => { called++; return (async function* () { yield replace(1, 'No'); })(); };
  await act(async () => root.render(app(runtime, { source, signal: controller.signal })));
  assert.equal(called, 0);
  assert.deepEqual(runtime.tree, []);
  const errors = [];
  const oneShot = (async function* () { called++; yield replace(1, 'No'); })();
  await act(async () => root.render(app(runtime, { source: oneShot, fallback: React.createElement('p', null, 'bad source'), onError: error => errors.push(error) })));
  assert.equal(called, 0);
  assert.match(errors[0]?.message ?? '', /one-shot/);
  assert.equal(element.textContent, 'bad source');
}));

test('progressive React preview renders inert nested text, then real components only after EOF', async () => withDom(async (root, element) => {
  let invoked = 0, actualRenders = 0, release;
  const runtime = new OpenUIRuntime({ actions: { save: () => { invoked++; } } });
  const components = {
    Card: ({ children }) => { actualRenders++; return React.createElement('section', null, children); },
    Text: 'p', Button: 'button',
  };
  const componentSchemas = { Card: { props: [] }, Text: { props: [] }, Button: { props: ['action'] } };
  const gate = new Promise(resolve => { release = resolve; });
  const source = () => (async function* () { yield '<Card><Text>Nested preview</Text>'; await gate; yield '<Button action="save">Save</Button></Card>'; })();
  await act(async () => root.render(React.createElement(bindings.OpenUIProvider, { runtime, components },
    React.createElement(bindings.OpenUIProgressiveStream, { source, componentSchemas, actions: ['save'] }))));
  assert.match(element.textContent, /Nested preview/);
  assert.ok(element.querySelector('[data-openui-preview]'));
  assert.equal(actualRenders, 0);
  assert.equal(runtime.tree.length, 0);
  assert.equal(element.querySelector('button'), null);
  await act(async () => { release(); await Promise.resolve(); });
  assert.equal(element.querySelector('[data-openui-preview]'), null);
  assert.ok(actualRenders > 0);
  assert.equal(runtime.tree.length, 1);
  assert.equal(element.querySelector('button').textContent, 'Save');
  await act(async () => element.querySelector('button').click());
  assert.equal(invoked, 1);
  await act(async () => root.unmount());
  assert.deepEqual(runtime.tree, []);
}));

test('progressive React unmount while nested preview is blocked cannot commit late source', async () => withDom(async (root, element) => {
  const runtime = new OpenUIRuntime();
  let release, returned = 0;
  const source = () => ({ [Symbol.asyncIterator]() { let first = true; return {
    next() { if (first) { first = false; return Promise.resolve({ done: false, value: '<Card><Text>Visible</Text>' }); }
      return new Promise(resolve => { release = resolve; }); },
    return() { returned++; return Promise.resolve({ done: true }); },
  }; } });
  await act(async () => root.render(React.createElement(bindings.OpenUIProvider, { runtime, components: { Card: 'section', Text: 'p' } },
    React.createElement(bindings.OpenUIProgressiveStream, { source, componentSchemas: { Card: { props: [] }, Text: { props: [] } } }))));
  assert.match(element.textContent, /Visible/);
  assert.equal(runtime.tree.length, 0);
  await act(async () => root.unmount());
  release({ done: false, value: '</Card>' });
  await Promise.resolve(); await Promise.resolve();
  assert.equal(runtime.tree.length, 0);
  assert.equal(element.textContent, '');
  assert.equal(returned, 1);
}));

test('external progressive abort discards preview and no longer shows a busy marker', async () => withDom(async (root, element) => {
  const runtime = new OpenUIRuntime(), controller = new AbortController();
  let release;
  const source = () => ({ [Symbol.asyncIterator]() { let first = true; return {
    next() { if (first) { first = false; return Promise.resolve({ done: false, value: '<Card><Text>Pending</Text>' }); }
      return new Promise(resolve => { release = resolve; }); },
    return() { return Promise.resolve({ done: true }); },
  }; } });
  await act(async () => root.render(React.createElement(bindings.OpenUIProvider, { runtime, components: { Card: 'section', Text: 'p' } },
    React.createElement(bindings.OpenUIProgressiveStream, { source, signal: controller.signal, componentSchemas: { Card: { props: [] }, Text: { props: [] } } }))));
  assert.ok(element.querySelector('[aria-busy="true"]'));
  await act(async () => controller.abort());
  assert.equal(element.textContent, '');
  assert.equal(element.querySelector('[aria-busy="true"]'), null);
  release({ done: false, value: '</Card>' });
  assert.deepEqual(runtime.tree, []);
}));
