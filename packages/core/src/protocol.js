import { parseDocument } from '@open-inteligenceui/parser';
import { compileDocument } from '@open-inteligenceui/compiler';

export const PROTOCOL_VERSION = Object.freeze({ major: 0, minor: 1 });
export class ProtocolError extends Error {
  constructor(code, message) { super(message); this.name = 'ProtocolError'; this.code = code; }
}

function readExactRecord(value, keys, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ProtocolError('INVALID_ENVELOPE', `${label} must be a plain data object`);
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new ProtocolError('INVALID_ENVELOPE', `${label} must be a plain data object`);
  }
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const actual = Reflect.ownKeys(descriptors);
  if (actual.length !== keys.length || !keys.every(key => Object.hasOwn(descriptors, key) && Object.hasOwn(descriptors[key], 'value'))) {
    throw new ProtocolError('INVALID_ENVELOPE', `${label} must contain exactly the required data fields`);
  }
  return keys.map(key => descriptors[key].value);
}

/** Validate metadata independently of any transport or credentials. */
export function validateProtocolVersion(version) {
  const [major, minor] = readExactRecord(version, ['major', 'minor'], 'Protocol version');
  if (![major, minor].every(value => Number.isSafeInteger(value) && value >= 0)) {
    throw new ProtocolError('INVALID_ENVELOPE', 'Protocol version fields must be nonnegative safe integers');
  }
  if (major !== PROTOCOL_VERSION.major || minor !== PROTOCOL_VERSION.minor) {
    throw new ProtocolError('UNSUPPORTED_PROTOCOL_VERSION', 'Unsupported OpenUI protocol version');
  }
  return PROTOCOL_VERSION;
}

/** Additive entrypoint for a host-owned, versioned document envelope. */
export function parseDocumentEnvelope(envelope, options) {
  const [version, source] = readExactRecord(envelope, ['version', 'source'], 'Document envelope');
  const validatedVersion = validateProtocolVersion(version);
  if (typeof source !== 'string') throw new ProtocolError('INVALID_ENVELOPE', 'Document source must be a string');
  return { version: validatedVersion, ...parseDocument(source, options) };
}

/** Produce versioned instructions only from validated source and host configuration. */
export function compileDocumentEnvelope(envelope, options) {
  const [version, source] = readExactRecord(envelope, ['version', 'source'], 'Document envelope');
  const validatedVersion = validateProtocolVersion(version);
  if (typeof source !== 'string') throw new ProtocolError('INVALID_ENVELOPE', 'Document source must be a string');
  return Object.freeze({ version: validatedVersion, ...compileDocument(source, options) });
}

/** Strict draft event envelope. The host owns the destination region. */
export function validateRegionEvent(envelope) {
  const opDescriptor = envelope && typeof envelope === 'object'
    ? Object.getOwnPropertyDescriptor(envelope, 'op') : null;
  const op = opDescriptor && Object.hasOwn(opDescriptor, 'value') ? opDescriptor.value : null;
  const fields = op === 'replace' ? ['version', 'seq', 'op', 'source']
    : op === 'patch' ? ['version', 'seq', 'op', 'key', 'source']
    : op === 'remove' ? ['version', 'seq', 'op', 'key'] : null;
  if (!fields) throw new ProtocolError('INVALID_ENVELOPE', 'Unsupported region event operation');
  const values = readExactRecord(envelope, fields, 'Region event');
  const validated = Object.fromEntries(fields.map((key, index) => [key, values[index]]));
  if (validated.op !== op) throw new ProtocolError('INVALID_ENVELOPE', 'Region event operation changed during validation');
  validated.version = validateProtocolVersion(validated.version);
  if (!Number.isSafeInteger(validated.seq) || validated.seq < 1) {
    throw new ProtocolError('INVALID_ENVELOPE', 'Region event sequence must be a positive safe integer');
  }
  if (op !== 'replace' && (typeof validated.key !== 'string' || !validated.key.length)) {
    throw new ProtocolError('INVALID_ENVELOPE', 'Region key must be a nonempty string');
  }
  if (op !== 'remove' && typeof validated.source !== 'string') {
    throw new ProtocolError('INVALID_ENVELOPE', 'Region source must be a string');
  }
  return Object.freeze(validated);
}
