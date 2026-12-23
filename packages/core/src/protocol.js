import { parseDocument } from '@open-inteligenceui/parser';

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
