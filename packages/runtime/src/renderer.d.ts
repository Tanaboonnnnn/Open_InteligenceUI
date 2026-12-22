export interface RendererAdapter<Instruction = unknown, Output = unknown> {
  render(instructions: Instruction[]): Output;
  dispose?(): void;
}
export declare function assertRendererAdapter<Instruction = unknown, Output = unknown>(adapter: RendererAdapter<Instruction, Output>): RendererAdapter<Instruction, Output>;
