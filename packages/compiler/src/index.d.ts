import type { ExpressionNode } from './expression.js';
export interface PropertySchema { type?: 'any' | 'string' | 'number' | 'boolean' | 'null' | 'expression' | 'resource'; required?: boolean; enum?: unknown[]; min?: number; max?: number; minLength?: number; maxLength?: number }
export interface ComponentDefinition { props?: string[] | Record<string, PropertySchema>; requiredProps?: string[] }
export interface CompiledText { op: 'text'; value: string }
export interface CompiledExpression { op: 'expression'; expression: ExpressionNode }
export interface CompiledComponent { op: 'component'; name: string; key?: string; props: Record<string, unknown>; children: CompiledNode[] }
export type CompiledNode = CompiledText | CompiledExpression | CompiledComponent;
export declare class CompileError extends Error { span?: unknown }
export interface CompileLimits { maxInputBytes?: number; maxParseNodes?: number; maxParseDepth?: number; maxNodes?: number; maxDepth?: number; maxExpressionLength?: number; maxProps?: number }
export declare function compileDocument(source: string, options?: { components?: Map<string, ComponentDefinition> | Record<string, ComponentDefinition>; actions?: string[]; resources?: string[]; limits?: CompileLimits }): { status: 'complete'; instructions: CompiledNode[] } | { status: 'pending'; pending: { offset: number } };
export declare function compileNodes(nodes: readonly import('@open-inteligenceui/parser').ASTNode[], options?: { components?: Map<string, ComponentDefinition> | Record<string, ComponentDefinition>; actions?: string[]; resources?: string[]; limits?: CompileLimits }): { status: 'complete'; instructions: CompiledNode[] };
