export { parseDocument, ParseError } from '@open-inteligenceui/parser';
export type { ASTNode, ComponentNode, TextNode, ExpressionNode, LiteralNode, SourcePosition, SourceSpan } from '@open-inteligenceui/parser';
export type { ExpressionNode as ParserExpressionNode } from '@open-inteligenceui/parser';
export { compileDocument, compileNodes, CompileError } from '@open-inteligenceui/compiler';
export type { ComponentDefinition, PropertySchema, CompileLimits, CompiledNode, CompiledComponent } from '@open-inteligenceui/compiler';
export { parseExpression, evaluateExpression, ExpressionError } from '@open-inteligenceui/compiler/expression';
export type { ExpressionNode as ExpressionAST } from '@open-inteligenceui/compiler/expression';
export { OpenUIRuntime, RuntimeError, ResourceResolver, ResourceError, validateResourceReference } from '@open-inteligenceui/runtime';
export type { RuntimeLimits, ResourceReference, ResourceErrorCode, ResourceHandler } from '@open-inteligenceui/runtime';
export { assertRendererAdapter } from '@open-inteligenceui/runtime/renderer';
export type { RendererAdapter } from '@open-inteligenceui/runtime/renderer';
export { IncrementalParser, IncrementalTokenizer, IncrementalTreeParser, StreamParseError, consumeStream, runUIStream, runProgressiveUIStream } from '@open-inteligenceui/streaming';

export { PROTOCOL_VERSION, ProtocolError, validateProtocolVersion, parseDocumentEnvelope, compileDocumentEnvelope, validateRegionEvent } from './protocol.js';
export type { ProtocolVersion, DocumentEnvelope, ProtocolErrorCode, RegionStreamEvent } from './protocol.js';

export { runRegionStream } from './region-stream.js';
export type { RegionStreamOptions, RegionStreamUpdate } from './region-stream.js';

export { toDiagnostic } from './diagnostic.js';
export type { Diagnostic, DiagnosticCode, DiagnosticLocation } from './diagnostic.js';

export type { LexicalToken, PreviewNode, ProgressivePreview } from '@open-inteligenceui/streaming';
