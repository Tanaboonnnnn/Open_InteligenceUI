import React from 'react';
import { createRoot } from 'react-dom/client';
import { compileDocument } from '../../../packages/compiler/src/index.js';
import { OpenUIRuntime } from '../../../packages/runtime/src/index.js';
import { createReactRenderer } from '../../../packages/react/src/index.js';
import './styles.css';

const h = React.createElement;
const sample = `<Title level={1}>Weekly snapshot</Title>

<Grid columns={2}>
  <Card title="Revenue">
    <Title>$24,850</Title>
    <Badge tone="positive">+12.8%</Badge>
  </Card>
  <Card title="Active users">
    <Title>1,284</Title>
    <Text>Across all workspaces</Text>
  </Card>
</Grid>

<Card title="Quick actions">
  <Text>These buttons call host-registered actions, not model-supplied JavaScript.</Text>
  <Row>
    <Button action="refresh">Refresh data</Button>
    <Button action="export" variant="secondary">Export report</Button>
  </Row>
</Card>`;

const components = {
  Card: { props: ['title', 'key'], requiredProps: ['title'] },
  Title: { props: [] },
  Text: { props: [] },
  Badge: { props: ['tone'] },
  Row: { props: [] },
  Grid: { props: ['columns'] },
  Divider: { props: [] },
  Button: { props: ['action', 'variant', 'disabled'] },
};

const actions = {
  refresh: async () => { setStatus('Refresh action received by host.'); },
  export: async () => { setStatus('Export action received by host.'); },
};
const runtime = new OpenUIRuntime({ actions });
const hostComponents = {
  Card: ({ title, children }) => h('section', { className: 'card' }, h('h3', null, title), children),
  Title: ({ children }) => h('div', { className: 'metric-title' }, children),
  Text: ({ children }) => h('p', { className: 'body-copy' }, children),
  Badge: ({ tone = 'neutral', children }) => h('span', { className: `badge ${tone}` }, children),
  Row: ({ children }) => h('div', { className: 'row' }, children),
  Grid: ({ columns = 2, children }) => h('div', { className: 'grid', style: { gridTemplateColumns: `repeat(${Math.max(1, Math.min(4, Number(columns) || 2))}, minmax(0, 1fr))` } }, children),
  Divider: () => h('hr', { className: 'divider' }),
  Button: ({ variant = 'primary', children, ...props }) => h('button', { ...props, className: `action ${variant}` }, children),
};

let editor;
let output;
let statusNode;
function setStatus(message, isError = false) {
  if (!statusNode) return;
  statusNode.textContent = message;
  statusNode.className = isError ? 'status error' : 'status';
}

function render() {
  try {
    const compiled = compileDocument(editor.value, { components, actions: Object.keys(actions) });
    if (compiled.status !== 'complete') { setStatus('Waiting for a complete component…'); return; }
    const instructions = runtime.apply(compiled.instructions);
    const renderer = createReactRenderer({ React, components: hostComponents, runtime, data: { account: { name: 'Developer' } } });
    output.render(h(React.Fragment, null, ...renderer.render(instructions)));
    setStatus(`Rendered ${compiled.instructions.length} top-level nodes.`);
  } catch (error) {
    output.render(h('div', { className: 'error-panel' }, error.message));
    setStatus('Compilation failed. Unsafe or unsupported syntax is rejected.', true);
  }
}

function App() {
  return h('main', { className: 'shell' },
    h('header', { className: 'topbar' },
      h('div', { className: 'brand' }, h('span', { className: 'brand-mark' }, 'O'), h('div', null, h('strong', null, 'OpenUI Runtime'), h('small', null, 'Developer playground'))),
      h('span', { className: 'version' }, 'PROTOCOL DRAFT 0.1')),
    h('section', { className: 'intro' }, h('p', { className: 'eyebrow' }, 'MODEL-DRIVEN INTERFACES'), h('h1', null, 'Build interfaces from a stream.'), h('p', null, 'Edit the constrained JSX-like protocol and preview the compiled React output. Model expressions are parsed as data and never evaluated as JavaScript.'), h('div', { className: 'notice' }, 'Local demo · No API key · Host actions are explicitly allowlisted')),
    h('section', { className: 'workspace' },
      h('div', { className: 'panel editor-panel' }, h('div', { className: 'panel-head' }, h('span', null, 'SOURCE'), h('button', { className: 'text-button', onClick: () => { editor.value = sample; render(); } }, 'Reset example')), h('textarea', { id: 'source', spellCheck: false, 'aria-label': 'OpenUI source editor', defaultValue: sample }), h('div', { className: 'panel-foot' }, h('span', null, 'Constrained JSX · Markdown text'), h('button', { className: 'run-button', onClick: render }, 'Render preview →'))),
      h('div', { className: 'panel preview-panel' }, h('div', { className: 'panel-head' }, h('span', null, 'LIVE PREVIEW'), h('span', { className: 'preview-dot' }, 'LOCAL RENDER')), h('div', { id: 'preview', className: 'preview-content' }), h('div', { id: 'status', className: 'status', role: 'status', 'aria-live': 'polite' }, 'Ready to render.'))),
    h('footer', null, 'Open source · MIT License · React renderer · No arbitrary JavaScript execution'));
}

createRoot(document.getElementById('root')).render(h(App));
editor = document.getElementById('source');
output = createRoot(document.getElementById('preview'));
statusNode = document.getElementById('status');
render();
