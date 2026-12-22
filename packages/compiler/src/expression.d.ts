export interface LiteralExpression { type: 'Literal'; value: string | number | boolean | null }
export interface IdentifierExpression { type: 'Identifier'; name: string }
export interface MemberExpression { type: 'Member'; object: ExpressionNode; property: string }
export interface UnaryExpression { type: 'Unary'; operator: '!' | '+' | '-'; argument: ExpressionNode }
export interface BinaryExpression { type: 'Binary'; operator: string; left: ExpressionNode; right: ExpressionNode }
export interface ConditionalExpression { type: 'Conditional'; test: ExpressionNode; consequent: ExpressionNode; alternate: ExpressionNode }
export type ExpressionNode = LiteralExpression | IdentifierExpression | MemberExpression | UnaryExpression | BinaryExpression | ConditionalExpression;
export declare class ExpressionError extends Error { offset: number }
export declare function parseExpression(source: string): ExpressionNode;
export declare function evaluateExpression(ast: ExpressionNode, data?: Record<string, unknown>): unknown;
