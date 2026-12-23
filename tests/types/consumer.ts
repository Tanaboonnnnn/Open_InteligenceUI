import React from 'react';
import { compileDocument, compileNodes, OpenUIRuntime, parseDocument, runUIStream } from '@open-inteligenceui/core';
import type { ASTNode, ComponentDefinition, CompiledNode, RendererAdapter } from '@open-inteligenceui/core';
import { parseExpression } from '@open-inteligenceui/core';
import type { ExpressionAST, ParserExpressionNode } from '@open-inteligenceui/core';
import { OpenUI, OpenUIProvider, OpenUIStream, OpenUIRegionStream, OpenUIProgressiveStream, createReactRenderer } from '@open-inteligenceui/react';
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

import { runRegionStream, validateRegionEvent } from '@open-inteligenceui/core';
import type { RegionStreamEvent, RegionStreamUpdate } from '@open-inteligenceui/core';
const firstEvent: RegionStreamEvent = { version: PROTOCOL_VERSION, seq: 1, op: 'replace', source: '<Text />' };
const regionSource = (async function* () { yield validateRegionEvent(firstEvent); })();
void runRegionStream({ runtime, owner: Symbol('host'), source: regionSource, components: schemas,
  onUpdate: async (update: RegionStreamUpdate) => { updates.push(update); } });
// @ts-expect-error patch requires a source
const invalidPatch: RegionStreamEvent = { version: PROTOCOL_VERSION, seq: 2, op: 'patch', key: 'x' };
// @ts-expect-error remove cannot contain source
const invalidRemove: RegionStreamEvent = { version: PROTOCOL_VERSION, seq: 2, op: 'remove', key: 'x', source: '<Text />' };
// @ts-expect-error model event cannot select a region owner
const invalidOwner: RegionStreamEvent = { version: PROTOCOL_VERSION, seq: 1, op: 'replace', source: '', owner: 'other' };
void invalidPatch; void invalidRemove; void invalidOwner;

const regionComponent = React.createElement(OpenUIRegionStream, { source: () => (async function* () { yield firstEvent; })(), componentSchemas: schemas, onUpdate: update => updates.push(update) });
void regionComponent;

import { ResourceResolver, validateResourceReference } from '@open-inteligenceui/core';
import type { ResourceReference } from '@open-inteligenceui/core';
const resourceReference: ResourceReference = validateResourceReference({ kind: 'resource', id: 'avatar' });
const resolver = new ResourceResolver({ handlers: { avatar: async ({ signal }) => ({ label: signal.aborted ? '' : 'Ada' }) } });
void resolver.resolve(resourceReference);
void compileDocument('<Avatar image="avatar" />', { components: { Avatar: { props: { image: { type: 'resource' } } } }, resources: ['avatar'] });

import { compileDocumentEnvelope, toDiagnostic } from '@open-inteligenceui/core';
import type { Diagnostic } from '@open-inteligenceui/core';
const instructionEnvelope = compileDocumentEnvelope(envelope, { components: schemas });
if (instructionEnvelope.status === 'complete') { const v: 0 = instructionEnvelope.version.major; void v; }
const diagnostic: Diagnostic = toDiagnostic(new Error('host'));
void diagnostic;

import { IncrementalTokenizer } from '@open-inteligenceui/core';
import type { LexicalToken } from '@open-inteligenceui/core';
const tokenizer = new IncrementalTokenizer();
const lexicalTokens: LexicalToken[] = tokenizer.push('<Text>').tokens;
void lexicalTokens;

import { IncrementalTreeParser, runProgressiveUIStream } from '@open-inteligenceui/core';
import type { PreviewNode } from '@open-inteligenceui/core';
const partialParser = new IncrementalTreeParser();
const previewNodes: readonly PreviewNode[] = partialParser.push('<Text>').preview;
// @ts-expect-error provisional preview is not an AST
void compileNodes(previewNodes, { components: schemas });
void runProgressiveUIStream({ source: provider.stream(), runtime, components: schemas, onPreview: update => updates.push(update.preview) });
const progressive = React.createElement(OpenUIProgressiveStream, { source: () => provider.stream(), componentSchemas: schemas });
void progressive;

import { useOpenUIResource, type OpenUIResourceState } from '@open-inteligenceui/react';
function ResourceComponent() { const state: OpenUIResourceState = useOpenUIResource(resolver, resourceReference); return React.createElement('span', null, state.status); }
void ResourceComponent;
