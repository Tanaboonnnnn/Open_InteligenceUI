export interface ReactRendererOptions {
  React: { createElement(type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown };
  components: Record<string, unknown | { component: unknown }>;
  runtime?: { dispatch(action: string, input: unknown): Promise<unknown> };
  data?: Record<string, unknown>;
}
export declare function createReactRenderer(options: ReactRendererOptions): { render(instructions: unknown[]): unknown[] };
