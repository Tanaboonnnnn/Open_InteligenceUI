import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/index.js';

function thrown(fn) { try { fn(); } catch (error) { return error; } assert.fail('expected error'); }

test('stable diagnostics label parser, compiler and expression coordinates without inventing positions', () => {
  const parser = core.toDiagnostic(thrown(() => core.parseDocument('<Text></Wrong>')));
  assert.equal(parser.code, 'PARSE_ERROR');
  assert.equal(parser.severity, 'error');
  assert.equal(parser.location.scope, 'source');
  assert.equal(parser.location.start.offset, 6);
  assert.equal(parser.location.start.line, 1);
  const compiler = core.toDiagnostic(thrown(() => core.compileDocument('<Unknown />', { components: {} })));
  assert.equal(compiler.code, 'COMPILE_ERROR');
  assert.equal(compiler.location.scope, 'source');
  assert.equal(compiler.location.start.offset, 0);
  assert.equal(compiler.location.end.offset, 11);
  const expression = core.toDiagnostic(thrown(() => core.parseExpression('window.name')));
  assert.equal(expression.code, 'EXPRESSION_ERROR');
  assert.equal(expression.location.scope, 'expression');
  assert.equal(expression.location.start.offset, 0);
});

test('legacy stream offsets stay explicitly unclassified; no fake byte or document coordinates', () => {
  const error = new core.StreamParseError('legacy error', 7);
  const diagnostic = core.toDiagnostic(error);
  assert.equal(diagnostic.code, 'STREAM_ERROR');
  assert.equal(diagnostic.legacyStreamOffset, 7);
  assert.equal(Object.hasOwn(diagnostic, 'location'), false);
});

test('specific protocol/resource errors and cancellation retain stable codes', () => {
  assert.equal(core.toDiagnostic(new core.ProtocolError('INVALID_SEQUENCE', 'bad sequence')).code, 'INVALID_SEQUENCE');
  assert.equal(core.toDiagnostic(new core.ResourceError('RESOURCE_TIMEOUT', 'timed out')).code, 'RESOURCE_TIMEOUT');
  assert.equal(core.toDiagnostic(new DOMException('sensitive reason', 'AbortError')).code, 'ABORTED');
});

test('unknown errors never expose host message, stack, cause or spoofed fields', () => {
  const unknown = new Error('secret value', { cause: new Error('secret cause') });
  const diagnostic = core.toDiagnostic(unknown);
  assert.deepEqual(diagnostic, { code: 'HOST_ERROR', severity: 'error', message: 'Unexpected host error' });
  let invoked = false;
  const fake = Object.defineProperty({}, 'message', { get() { invoked = true; return 'secret'; } });
  assert.deepEqual(core.toDiagnostic(fake), diagnostic);
  assert.equal(invoked, false);
  assert.ok(Object.isFrozen(diagnostic));
});

test('accessor-backed message/span and malformed positions are omitted without invocation', () => {
  let invoked = false;
  const error = new core.CompileError('message', {});
  Object.defineProperty(error, 'message', { get() { invoked = true; return 'secret'; } });
  Object.defineProperty(error, 'span', { get() { invoked = true; return {}; } });
  const diagnostic = core.toDiagnostic(error);
  assert.equal(diagnostic.code, 'COMPILE_ERROR');
  assert.equal(diagnostic.message, 'Unable to compile source');
  assert.equal(Object.hasOwn(diagnostic, 'location'), false);
  assert.equal(invoked, false);
  assert.equal(core.toDiagnostic(undefined).code, 'HOST_ERROR');
});
