import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/index.js';

test('versioned document envelope parses on the supported version and keeps parser status', () => {
  assert.deepEqual(core.PROTOCOL_VERSION, { major: 0, minor: 1 });
  const envelope = { version: { major: 0, minor: 1 }, source: '<Text>hello</Text>' };
  const result = core.parseDocumentEnvelope(envelope);
  assert.equal(result.status, 'complete'); assert.equal(result.nodes[0].name, 'Text');
  assert.deepEqual(result.version, core.PROTOCOL_VERSION); assert.ok(Object.isFrozen(result.version));
  assert.equal(core.parseDocumentEnvelope({ ...envelope, source: '<Text>' }).status, 'pending');
});

test('unsupported major and minor fail closed before parsing invalid source', () => {
  for (const version of [{ major: 1, minor: 1 }, { major: 0, minor: 2 }]) {
    assert.throws(() => core.parseDocumentEnvelope({ version, source: '<bad' }), { name: 'ProtocolError', code: 'UNSUPPORTED_PROTOCOL_VERSION' });
  }
});

test('malformed metadata and extra fields are rejected without accessing getters', () => {
  let invoked = false;
  const source = Object.defineProperty({ version: { major: 0, minor: 1 } }, 'source', { enumerable: true, get() { invoked = true; return '<Text />'; } });
  for (const envelope of [null, [], source, { version: { major: '0', minor: 1 }, source: '' }, { version: { major: 0, minor: 1 }, source: '', unexpected: true }]) {
    assert.throws(() => core.parseDocumentEnvelope(envelope), { name: 'ProtocolError', code: 'INVALID_ENVELOPE' });
  }
  assert.equal(invoked, false);
});

test('protocol validation does not relax parser restrictions or limits', () => {
  const version = { major: 0, minor: 1 };
  assert.throws(() => core.parseDocumentEnvelope({ version, source: '<script />' }), core.ParseError);
  assert.throws(() => core.parseDocumentEnvelope({ version, source: '<Text>hello</Text>' }, { limits: { maxInputBytes: 4 } }), /Maximum input size/);
});
