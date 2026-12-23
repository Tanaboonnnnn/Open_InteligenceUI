import type { parseDocument } from '@open-inteligenceui/parser';
import type { compileDocument } from '@open-inteligenceui/compiler';
export interface ProtocolVersion { readonly major: number; readonly minor: number }
export interface DocumentEnvelope { readonly version: ProtocolVersion; readonly source: string }
export type ProtocolErrorCode = 'INVALID_ENVELOPE' | 'UNSUPPORTED_PROTOCOL_VERSION' | 'INVALID_SEQUENCE' | 'INVALID_OPERATION' | 'PAYLOAD_LIMIT' | 'REGION_BUSY';
export declare const PROTOCOL_VERSION: Readonly<{ major: 0; minor: 1 }>;
export declare class ProtocolError extends Error {
  readonly code: ProtocolErrorCode;
  constructor(code: ProtocolErrorCode, message: string);
}
export declare function validateProtocolVersion(version: unknown): typeof PROTOCOL_VERSION;
export declare function parseDocumentEnvelope(envelope: unknown, options?: Parameters<typeof parseDocument>[1]): ReturnType<typeof parseDocument> & { readonly version: typeof PROTOCOL_VERSION };
export declare function compileDocumentEnvelope(envelope: unknown, options?: Parameters<typeof compileDocument>[1]): ReturnType<typeof compileDocument> & { readonly version: typeof PROTOCOL_VERSION };

interface RegionEventBase { readonly version: ProtocolVersion; readonly seq: number }
export type RegionStreamEvent = RegionEventBase & (
  | { readonly op: 'replace'; readonly source: string; readonly key?: never }
  | { readonly op: 'patch'; readonly key: string; readonly source: string }
  | { readonly op: 'remove'; readonly key: string; readonly source?: never }
);
export declare function validateRegionEvent(envelope: unknown): Readonly<RegionStreamEvent>;
