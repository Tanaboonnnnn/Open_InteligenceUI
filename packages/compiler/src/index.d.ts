import type { ExpressionNode } from './expression.js';
export interface ComponentDefinition { props?: string[]; requiredProps?: string[] }
export interface CompiledText { op: 'text'; value: string }
export interface CompiledExpression { op: 'expression'; expression: ExpressionNode }
export interface CompiledComponent { op: 'component'; name: string; key?: string; props: Record<string, unknown>; children: CompiledNode[] }
export type CompiledNode = CompiledText | CompiledExpression | CompiledComponent;
export declare class CompileError extends Error { span?: unknown }
export declare function compileDocument(source: string, options?: { components?: Map<string, ComponentDefinition> | Record<string, ComponentDefinition>; actions?: string[] }): { status: 'complete'; instructions: CompiledNode[] } | { status: 'pending'; pending: { offset: number } };
export declare function compileNodes(nodes: import('../../parser/src/index.js').ASTNode[], options?: { components?: Map<string, ComponentDefinition> | Record<string, ComponentDefinition>; actions?: string[] }): { status: 'complete'; instructions: CompiledNode[] };
