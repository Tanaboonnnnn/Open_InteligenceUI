import React from 'react';
import { compileDocument, OpenUIRuntime, parseDocument, runUIStream } from '@open-inteligenceui/core';
import type { ASTNode, ComponentDefinition, CompiledNode, RendererAdapter } from '@open-inteligenceui/core';
import { OpenUI, OpenUIProvider, createReactRenderer } from '@open-inteligenceui/react';
import { getDefaultComponentSchemas, createDefaultComponentRegistry } from '@open-inteligenceui/components';
import { MockProvider } from '@open-inteligenceui/providers';

const schemas: Record<string, ComponentDefinition> = getDefaultComponentSchemas();
const parsed = parseDocument('<Text>Hello</Text>');
const nodes: ASTNode[] = parsed.nodes;
const result = compileDocument('<Text>Hello</Text>', { components: schemas });
const compiled: CompiledNode[] = result.status === 'complete' ? result.instructions : [];
const runtime = new OpenUIRuntime();
const adapter: RendererAdapter = createReactRenderer({
  React,
  components: createDefaultComponentRegistry(React),
  runtime,
});
adapter.render(compiled);
const component = React.createElement(OpenUIProvider, { runtime, components: createDefaultComponentRegistry(React) },
  React.createElement(OpenUI, { source: '<Text>Hello</Text>', componentSchemas: schemas }));
const provider = new MockProvider({ chunks: ['<Text>Hello</Text>'] });
void runUIStream({ provider, messages: [], components: schemas, runtime });
void nodes;
void component;
