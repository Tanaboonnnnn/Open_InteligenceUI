import type { SourcePosition } from '@open-inteligenceui/parser';
import type { ProtocolErrorCode } from './protocol.js';
import type { ResourceErrorCode } from '@open-inteligenceui/runtime';

export type DiagnosticCode = 'PARSE_ERROR' | 'COMPILE_ERROR' | 'EXPRESSION_ERROR' | 'STREAM_ERROR' | 'RUNTIME_ERROR'
  | 'PROTOCOL_ERROR' | 'RESOURCE_ERROR' | 'HOST_ERROR' | 'ABORTED' | ProtocolErrorCode | ResourceErrorCode;
export type DiagnosticLocation =
  | { readonly scope: 'source'; readonly start: Readonly<SourcePosition>; readonly end?: Readonly<SourcePosition> }
  | { readonly scope: 'expression'; readonly start: { readonly offset: number } };
export interface Diagnostic {
  readonly code: DiagnosticCode;
  readonly severity: 'error';
  readonly message: string;
  readonly location?: DiagnosticLocation;
  /** Historical stream offsets have mixed units and are not source locations. */
  readonly legacyStreamOffset?: number;
}
export declare function toDiagnostic(error: unknown): Diagnostic;
