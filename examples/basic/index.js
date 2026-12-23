import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { compileDocument, OpenUIRuntime } from '@open-inteligenceui/core';
import { createReactRenderer } from '@open-inteligenceui/react';

const source = `
<Card title="Account overview" key="account">
  <Text>Welcome, {account.name}</Text>
  <Button action="refresh">Refresh</Button>
</Card>`;

const components = {
  Card: { props: ['title', 'key'], requiredProps: ['title'] },
  Text: { props: [] },
  Button: { props: ['action'] },
};
const compiled = compileDocument(source, { components, actions: ['refresh'] });
if (compiled.status !== 'complete') throw new Error('Example document is incomplete');

const runtime = new OpenUIRuntime({ actions: { refresh: async () => ({ refreshed: true }) } });
const instructions = runtime.apply(compiled.instructions);
const renderer = createReactRenderer({
  React,
  components: { Card: 'section', Text: 'p', Button: 'button' },
  runtime,
  data: { account: { name: 'Tian' } },
});

console.log(renderToStaticMarkup(React.createElement(React.Fragment, null, ...renderer.render(instructions))));
