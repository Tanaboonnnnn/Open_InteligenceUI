import type { parseDocument } from '@open-inteligenceui/parser';
export interface ProtocolVersion { readonly major: number; readonly minor: number }
export interface DocumentEnvelope { readonly version: ProtocolVersion; readonly source: string }
export type ProtocolErrorCode = 'INVALID_ENVELOPE' | 'UNSUPPORTED_PROTOCOL_VERSION';
export declare const PROTOCOL_VERSION: Readonly<{ major: 0; minor: 1 }>;
export declare class ProtocolError extends Error {
  readonly code: ProtocolErrorCode;
  constructor(code: ProtocolErrorCode, message: string);
}
export declare function validateProtocolVersion(version: unknown): typeof PROTOCOL_VERSION;
export declare function parseDocumentEnvelope(envelope: unknown, options?: Parameters<typeof parseDocument>[1]): ReturnType<typeof parseDocument> & { readonly version: typeof PROTOCOL_VERSION };
