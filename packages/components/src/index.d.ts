export interface ComponentSchema { props: string[]; requiredProps?: string[] }
export declare function createDefaultComponentRegistry(React: { createElement(type: unknown, props: unknown, ...children: unknown[]): unknown }): Record<string, unknown>;
export declare function getDefaultComponentSchemas(): Record<string, ComponentSchema>;
