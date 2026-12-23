import React from 'react';
import { createRoot } from 'react-dom/client';
import { OpenUIRuntime, PROTOCOL_VERSION, compileDocument, ResourceResolver } from '@open-inteligenceui/core';
import { OpenUIProvider, OpenUI, OpenUIRegionStream, OpenUIProgressiveStream, useOpenUIResource } from '@open-inteligenceui/react';

const schema = { Counter: { props: ['key', 'label'] } };
const runtime = new OpenUIRuntime();
const other = Symbol('unrelated');
runtime.applyRegion(other, compileDocument('<Counter key="same" label="Unrelated" />', { components: schema }).instructions);
const Counter = ({ label }) => {
  const [count, setCount] = React.useState(0);
  return React.createElement('button', { onClick: () => setCount(value => value + 1) }, `${label}:${count}`);
};
let resourceSignal, resourceCalls = 0, resourceFinished = false;
const resolver = new ResourceResolver({ handlers: { avatar: async ({ signal }) => {
  resourceSignal = signal; resourceCalls++;
  try { await gate; return { label: 'Resource ready' }; } finally { resourceFinished = true; }
} } });
const ResourceView = ({ item }) => {
  const state = useOpenUIResource(resolver, item);
  return React.createElement('p', null, state.status === 'ready' ? state.value.label : state.status);
};
const components = { Counter, Card: "section", Text: "p", ResourceView,
  Broken: () => { throw Error('Synthetic host component error'); } };
let release, finished = false, waiting = false;
const gate = new Promise(resolve => { release = resolve; });
const source = () => (async function* () {
  try {
    yield { version: PROTOCOL_VERSION, seq: 1, op: 'replace', source: '<Counter key="same" label="First" />' };
    waiting = true;
    await gate;
    yield { version: PROTOCOL_VERSION, seq: 2, op: 'patch', key: 'same', source: '<Counter key="same" label="Updated" />' };
  } finally { finished = true; }
})();
const mode = new URLSearchParams(location.search).get('mode');
const progressiveSource = () => (async function* () {
  try {
    yield '<Card><Text>Nested preview</Text>';
    waiting = true;
    await gate;
    yield '<Counter key="same" label="Ready" /></Card>';
  } finally { finished = true; }
})();
const root = createRoot(document.getElementById('root'));
root.render(React.createElement(OpenUIProvider, { runtime, components },
  mode === 'progressive'
    ? React.createElement(OpenUIProgressiveStream, { source: progressiveSource, componentSchemas: { ...schema, Card: { props: [] }, Text: { props: [] } } })
    : mode === 'resource'
      ? React.createElement(OpenUI, { source: '<ResourceView item="avatar"/>', componentSchemas: { ResourceView: { props: { item: { type: 'resource' } } } }, resources: ['avatar'] })
      : mode === 'error'
        ? React.createElement(OpenUI, { source: '<Broken/>', componentSchemas: { Broken: { props: [] } }, fallback: React.createElement('p', null, 'Host fallback') })
        : React.createElement(OpenUIRegionStream, { source, componentSchemas: schema })));
window.fixture = {
  release, unmount: () => root.unmount(),
  finished: () => finished, waiting: () => waiting,
  regionCount: () => runtime.tree.length, resourceCalls: () => resourceCalls,
  resourceAborted: () => !!resourceSignal?.aborted, resourceFinished: () => resourceFinished,
  unrelatedLabel: () => runtime.getRegionTree(other)[0]?.props.label,
};
