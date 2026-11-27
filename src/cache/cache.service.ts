import { Inject, Injectable, Logger } from '@nestjs/common';
import { CACHE_STORE, CacheStore } from './cache-store.interface';

@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);

  constructor(@Inject(CACHE_STORE) private readonly store: CacheStore) {}

  async getOrLoad<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
    const cached = await this.tryCache(() => this.store.get(key), null);
    if (cached !== null) {
      try {
        return JSON.parse(cached) as T;
      } catch {
        this.logger.warn(`Discarding corrupt cache entry ${key}`);
      }
    }

    const value = await loader();
    await this.tryCache(() => this.store.set(key, JSON.stringify(value), ttlSeconds), undefined);
    return value;
  }

  async invalidate(...keys: string[]): Promise<void> {
    await this.tryCache(() => this.store.del(...keys), undefined);
  }

  private async tryCache<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      this.logger.warn(`Cache unavailable, falling back to source: ${(err as Error).message}`);
      return fallback;
    }
  }
}
