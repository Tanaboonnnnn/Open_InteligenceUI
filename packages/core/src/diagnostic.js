import { ParseError } from '@open-inteligenceui/parser';
import { CompileError } from '@open-inteligenceui/compiler';
import { ExpressionError } from '@open-inteligenceui/compiler/expression';
import { ResourceError, RuntimeError } from '@open-inteligenceui/runtime';
import { StreamParseError } from '@open-inteligenceui/streaming';
import { ProtocolError } from './protocol.js';

const PROTOCOL_CODES = new Set(['INVALID_ENVELOPE', 'UNSUPPORTED_PROTOCOL_VERSION', 'INVALID_SEQUENCE', 'INVALID_OPERATION', 'PAYLOAD_LIMIT', 'REGION_BUSY']);
const RESOURCE_CODES = new Set(['INVALID_REFERENCE', 'RESOURCE_NOT_GRANTED', 'RESOURCE_BUSY', 'RESOURCE_TIMEOUT', 'RESOURCE_FAILED', 'INVALID_RESULT']);
const HOST_ERROR = Object.freeze({ code: 'HOST_ERROR', severity: 'error', message: 'Unexpected host error' });

function ownData(value, key) {
  if (value == null || (typeof value !== 'object' && typeof value !== 'function')) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined;
}
function isIndex(value) { return Number.isSafeInteger(value) && value >= 0; }
function sourcePosition(offset, line, column) {
  if (!isIndex(offset) || !Number.isSafeInteger(line) || line < 1 || !Number.isSafeInteger(column) || column < 1) return undefined;
  return Object.freeze({ offset, line, column });
}
function spanPosition(value) {
  return sourcePosition(ownData(value, 'offset'), ownData(value, 'line'), ownData(value, 'column'));
}
function diagnostic(code, error, fallback, extras = {}) {
  const message = ownData(error, 'message');
  return Object.freeze({ code, severity: 'error', message: typeof message === 'string' ? message : fallback, ...extras });
}

/** Host-facing, additive diagnostic. Never includes raw stack or cause data. */
export function toDiagnostic(error) {
  try {
    if (error instanceof ParseError) {
      const start = sourcePosition(ownData(error, 'offset'), ownData(error, 'line'), ownData(error, 'column'));
      return diagnostic('PARSE_ERROR', error, 'Unable to parse source', start ? { location: Object.freeze({ scope: 'source', start }) } : {});
    }
    if (error instanceof CompileError) {
      const span = ownData(error, 'span');
      const start = spanPosition(ownData(span, 'start'));
      const end = spanPosition(ownData(span, 'end'));
      return diagnostic('COMPILE_ERROR', error, 'Unable to compile source', start && end && end.offset >= start.offset
        ? { location: Object.freeze({ scope: 'source', start, end }) } : {});
    }
    if (error instanceof ExpressionError) {
      const offset = ownData(error, 'offset');
      return diagnostic('EXPRESSION_ERROR', error, 'Invalid expression', isIndex(offset)
        ? { location: Object.freeze({ scope: 'expression', start: Object.freeze({ offset }) }) } : {});
    }
    if (error instanceof StreamParseError) {
      const offset = ownData(error, 'offset');
      // Legacy offsets may be a fragment code-unit offset, total byte count,
      // or chunk count; do not claim they are absolute source coordinates.
      return diagnostic('STREAM_ERROR', error, 'Stream processing failed', isIndex(offset) ? { legacyStreamOffset: offset } : {});
    }
    if (error instanceof ProtocolError) {
      const code = ownData(error, 'code');
      return diagnostic(PROTOCOL_CODES.has(code) ? code : 'PROTOCOL_ERROR', error, 'Protocol validation failed');
    }
    if (error instanceof ResourceError) {
      const code = ownData(error, 'code');
      return diagnostic(RESOURCE_CODES.has(code) ? code : 'RESOURCE_ERROR', error, 'Resource request failed');
    }
    if (error instanceof RuntimeError) return diagnostic('RUNTIME_ERROR', error, 'Runtime operation failed');
    if (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'AbortError') {
      return Object.freeze({ code: 'ABORTED', severity: 'error', message: 'Operation aborted' });
    }
  } catch { /* An unexpected executable host object is not a trusted diagnostic. */ }
  return HOST_ERROR;
}
