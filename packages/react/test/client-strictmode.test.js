import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { OpenUIRuntime } from '@open-inteligenceui/runtime';
import { OpenUI, OpenUIProvider, OpenUIStream } from '../src/entry.js';

test('real React client StrictMode restarts with a fresh host source and cleans up on unmount', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>');
  const original = { window: globalThis.window, document: globalThis.document,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const element = dom.window.document.getElementById('root');
  const root = createRoot(element);
  let subscriptions = 0;
  const failures = [];
  const runtime = new OpenUIRuntime();
  const source = () => {
    subscriptions++;
    return (async function* () { yield '<Card title="ready" key="card" />'; })();
  };
  try {
    await act(async () => {
      root.render(React.createElement(React.StrictMode, null,
        React.createElement(OpenUIProvider, { runtime, components: { Card: 'section' } },
          React.createElement(OpenUIStream, { source, componentSchemas: { Card: { props: ['title', 'key'] } },
            onError: error => failures.push(error) }))));
      await new Promise(resolve => setTimeout(resolve, 25));
    });
    assert.ok(subscriptions >= 2, 'StrictMode should replay the effect');
    assert.equal(element.querySelector('section')?.getAttribute('title'), 'ready');
    assert.equal(runtime.tree.length, 1);
    assert.deepEqual(failures, []);
    await act(async () => root.unmount());
    assert.deepEqual(runtime.tree, []);
  } finally {
    if (element.isConnected && root) { try { await act(async () => root.unmount()); } catch {} }
    dom.window.close();
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});

test('one-shot generator supplied as a React stream prop fails closed with a helpful message', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>');
  const oldWindow = globalThis.window, oldDocument = globalThis.document;
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(dom.window.document.getElementById('root'));
  let pulls = 0;
  const source = (async function* () { pulls++; yield '<Card />'; })();
  const failures = [];
  try {
    await act(async () => {
      root.render(React.createElement(OpenUIProvider, { runtime: new OpenUIRuntime(), components: { Card: 'section' } },
        React.createElement(OpenUIStream, { source, componentSchemas: { Card: { props: [] } },
          fallback: React.createElement('p', null, 'invalid source'), onError: error => failures.push(error) })));
      await new Promise(resolve => setTimeout(resolve, 25));
    });
    assert.equal(pulls, 0, 'one-shot stream must not be consumed even once');
    assert.match(failures[0]?.message ?? '', /source factory|one-shot/i);
    assert.match(dom.window.document.body.textContent, /invalid source/);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});

test('React hydration mounts sibling keyed documents as separate state owners', async () => {
  const schema = { Card: { props: ['title', 'key'] } };
  const app = runtime => React.createElement(OpenUIProvider, { runtime, components: { Card: 'section' } },
    React.createElement(React.Fragment, null,
      React.createElement(OpenUI, { key: 'first', source: '<Card key="shared" title="one" />', componentSchemas: schema }),
      React.createElement(OpenUI, { key: 'second', source: '<Card key="shared" title="two" />', componentSchemas: schema })));
  const server = renderToString(app(new OpenUIRuntime({ limits: { maxNodes: 1 } })));
  assert.match(server, /title="one"/);
  assert.match(server, /title="two"/);
  const dom = new JSDOM(`<!doctype html><div id="root">${server}</div>`);
  const oldWindow = globalThis.window, oldDocument = globalThis.document;
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const client = new OpenUIRuntime({ limits: { maxNodes: 1 } });
  let root;
  try {
    await act(async () => {
      root = hydrateRoot(dom.window.document.getElementById('root'), app(client));
      await Promise.resolve();
    });
    assert.equal(client.tree.length, 2);
    assert.deepEqual(client.tree.map(node => node.props.title), ['one', 'two']);
    assert.throws(() => client.getState('shared', 'x', 0), /ambiguous/);
    await act(async () => root.unmount());
    assert.deepEqual(client.tree, []);
  } finally {
    if (root && client.tree.length) await act(async () => root.unmount());
    dom.window.close();
    if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});

test('pre-aborted React stream does not call a host source factory', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>');
  const original = { window: globalThis.window, document: globalThis.document, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(dom.window.document.getElementById('root'));
  const runtime = new OpenUIRuntime(), controller = new AbortController(); controller.abort();
  let subscriptions = 0;
  const source = () => { subscriptions++; return (async function* () { yield '<Card />'; })(); };
  try {
    await act(async () => {
      root.render(React.createElement(OpenUIProvider, { runtime, components: { Card: 'section' } },
        React.createElement(OpenUIStream, { source, signal: controller.signal, componentSchemas: { Card: { props: [] } } })));
    });
    assert.equal(subscriptions, 0);
    assert.deepEqual(runtime.tree, []);
  } finally {
    await act(async () => root.unmount()); dom.window.close();
    for (const [key, value] of Object.entries(original)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; }
  }
});
