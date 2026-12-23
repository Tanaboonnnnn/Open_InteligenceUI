export interface ComponentSchema { props: string[] | Record<string, { type?: 'any' | 'string' | 'number' | 'boolean' | 'null' | 'expression'; required?: boolean; enum?: unknown[]; min?: number; max?: number; minLength?: number; maxLength?: number }>; requiredProps?: string[] }
export declare function createDefaultComponentRegistry(React: { createElement(type: unknown, props: unknown, ...children: unknown[]): unknown }): Record<string, unknown>;
export declare function getDefaultComponentSchemas(): Record<string, ComponentSchema>;
