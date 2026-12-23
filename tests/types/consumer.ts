import React from 'react';
import { compileDocument, OpenUIRuntime, parseDocument, runUIStream } from '@open-inteligenceui/core';
import type { ASTNode, ComponentDefinition, CompiledNode, RendererAdapter } from '@open-inteligenceui/core';
import { parseExpression } from '@open-inteligenceui/core';
import type { ExpressionAST, ParserExpressionNode } from '@open-inteligenceui/core';
import { OpenUI, OpenUIProvider, OpenUIStream, createReactRenderer } from '@open-inteligenceui/react';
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
const streamComponent = React.createElement(OpenUIStream, {
  source: ({ signal }: { signal: AbortSignal }) => (async function* () { if (!signal.aborted) yield '<Text>Hello</Text>'; })(),
  componentSchemas: schemas,
});
const provider = new MockProvider({ chunks: ['<Text>Hello</Text>'] });
const expression: ExpressionAST = parseExpression('1 + 2');
const parsedExpression: ParserExpressionNode = { type: 'Expression', source: '1', span: { start: { offset: 0, line: 1, column: 1 }, end: { offset: 1, line: 1, column: 2 } } };
provider.stream({ messages: [] });
void runUIStream({ provider, messages: [], components: schemas, runtime });
void runUIStream({ source: provider.stream({ messages: [] }), components: schemas, runtime });
void nodes;
void expression;
void parsedExpression;
void component;
void streamComponent;

// Runtime requires exactly one source lane, so public types must reject invalid calls.
// @ts-expect-error source and provider are mutually exclusive
void runUIStream({ source: provider.stream(), provider, components: schemas, runtime });
// @ts-expect-error a source or provider is required
void runUIStream({ components: schemas, runtime });
void runUIStream({ provider, components: schemas, runtime, onUpdate: async () => { await Promise.resolve(); } });
const updates: unknown[] = [];
void runUIStream({ provider, components: schemas, runtime, onUpdate: update => updates.push(update) });

import { PROTOCOL_VERSION, parseDocumentEnvelope, validateProtocolVersion } from '@open-inteligenceui/core';
import type { DocumentEnvelope } from '@open-inteligenceui/core';
const envelope: DocumentEnvelope = { version: PROTOCOL_VERSION, source: '<Text>Hello</Text>' };
const envelopeResult = parseDocumentEnvelope(envelope);
const supportedMajor: 0 = validateProtocolVersion(envelope.version).major;
if (envelopeResult.status === 'complete') { const envelopeNodes: ASTNode[] = envelopeResult.nodes; void envelopeNodes; }
void supportedMajor;
