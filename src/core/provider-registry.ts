import type { InsightProvider, ConnectionHandle } from '../providers/types.js';

export class ProviderRegistry {
  private providers = new Map<string, InsightProvider>();

  register(provider: InsightProvider): void {
    this.providers.set(provider.id, provider);
  }

  get(id: string): InsightProvider | undefined {
    return this.providers.get(id);
  }

  list(): InsightProvider[] {
    return Array.from(this.providers.values());
  }

  has(id: string): boolean {
    return this.providers.has(id);
  }
}
