import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { compileDocument, OpenUIRuntime, parseDocument, parseDocumentEnvelope, PROTOCOL_VERSION } from '@open-inteligenceui/core';
import { OpenUIProvider, OpenUI, OpenUIRegionStream, useOpenUIResource, createReactRenderer } from '@open-inteligenceui/react';
import { createDefaultComponentRegistry, getDefaultComponentSchemas } from '@open-inteligenceui/components';
import { MockProvider } from '@open-inteligenceui/providers';

assert.equal(typeof OpenUIRegionStream, 'function');
assert.equal(typeof useOpenUIResource, 'function');
const source = '<Card title="Portable SDK" key="greeting"><Text>Hello from another app</Text></Card>';
assert.equal(parseDocument(source).status, 'complete');
assert.equal(parseDocumentEnvelope({version: PROTOCOL_VERSION, source}).status, 'complete');
const schemas = getDefaultComponentSchemas();
const compiled = compileDocument(source, { components: schemas });
assert.equal(compiled.status, 'complete');
const runtime = new OpenUIRuntime();
const components = createDefaultComponentRegistry(React);
const element = React.createElement(
  OpenUIProvider, { runtime, components },
  React.createElement(OpenUI, { source, componentSchemas: schemas }),
);
const html = renderToStaticMarkup(element);
assert.match(html, /Portable SDK/);
assert.match(html, /Hello from another app/);

const renderer = createReactRenderer({ React, components, runtime });
const staticallyRendered = renderer.render(runtime.apply(compiled.instructions));
assert.equal(staticallyRendered.length, 1);

const text = [];
for await (const chunk of new MockProvider({ chunks: ['<Text>hello', ' world</Text>'] }).stream({ messages: [] })) text.push(chunk);
assert.equal(text.join(''), '<Text>hello world</Text>');
console.log('PASS: external consumer imported packed Core, React, Components, and Providers packages');
