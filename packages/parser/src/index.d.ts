export interface SourcePosition { offset: number; line: number; column: number }
export interface SourceSpan { start: SourcePosition; end: SourcePosition }
export interface LiteralNode { type: 'Literal'; value: string | number | boolean | null; raw: string }
export interface ExpressionNode { type: 'Expression'; source: string; span: SourceSpan }
export interface TextNode { type: 'Text'; value: string; span: SourceSpan }
export interface ComponentNode {
  type: 'Component';
  name: string;
  props: Record<string, LiteralNode | ExpressionNode>;
  children: ASTNode[];
  selfClosing: boolean;
  span: SourceSpan;
}
export type ASTNode = TextNode | ExpressionNode | ComponentNode;
export interface CompleteParse { status: 'complete'; nodes: ASTNode[]; consumed: number }
export interface PendingParse { status: 'pending'; nodes: []; consumed: 0; pending: { offset: number } }
export declare class ParseError extends Error {
  offset: number;
  line: number;
  column: number;
}
export declare function parseDocument(source: string, options?: { limits?: { maxInputBytes?: number; maxDepth?: number; maxNodes?: number } }): CompleteParse | PendingParse;
