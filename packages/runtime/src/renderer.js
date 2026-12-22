/** Runtime-neutral renderer contract. Implementations own platform-specific output and cleanup. */
export function assertRendererAdapter(adapter) {
  if (!adapter || typeof adapter.render !== 'function') throw new TypeError('Renderer adapter must implement render(instructions)');
  if (adapter.dispose !== undefined && typeof adapter.dispose !== 'function') throw new TypeError('Renderer adapter dispose must be a function when provided');
  return adapter;
}
