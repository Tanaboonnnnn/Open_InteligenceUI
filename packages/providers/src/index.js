export class ProviderError extends Error {
  constructor(message, { status, provider, cause } = {}) { super(message, { cause }); this.name = 'ProviderError'; this.status = status; this.provider = provider; }
}

/** Deterministic no-network provider for tests, demos, and recorded fixtures. */
export class MockProvider {
  constructor({ chunks = [], delayMs = 0, errorAt = -1 } = {}) { this.chunks = [...chunks]; this.delayMs = delayMs; this.errorAt = errorAt; }
  async *stream() {
    for (let i = 0; i < this.chunks.length; i++) {
      if (i === this.errorAt) throw new ProviderError('Mock provider injected failure', { provider: 'mock' });
      if (this.delayMs > 0) await new Promise(resolve => setTimeout(resolve, this.delayMs));
      yield String(this.chunks[i]);
    }
  }
}
