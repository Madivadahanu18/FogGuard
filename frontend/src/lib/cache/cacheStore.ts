import { del, get, set } from 'idb-keyval';

export interface CacheEntry<T> {
  data: T;
  fetched_at: string;
  key: string;
}

export interface CacheStorageBackend {
  get<T>(key: string): Promise<CacheEntry<T> | undefined>;
  set<T>(key: string, value: CacheEntry<T>): Promise<void>;
  del(key: string): Promise<void>;
}

const idbBackend: CacheStorageBackend = {
  get: <T>(key: string) => get<CacheEntry<T>>(key),
  set: <T>(key: string, value: CacheEntry<T>) => set(key, value),
  del: (key: string) => del(key),
};

export function createMemoryCacheBackend(): CacheStorageBackend {
  const store = new Map<string, CacheEntry<unknown>>();
  return {
    async get<T>(key: string) {
      return store.get(key) as CacheEntry<T> | undefined;
    },
    async set<T>(key: string, value: CacheEntry<T>) {
      store.set(key, value as CacheEntry<unknown>);
    },
    async del(key: string) {
      store.delete(key);
    },
  };
}

export class CacheStore {
  private readonly backend: CacheStorageBackend;
  private readonly prefix: string;

  constructor(backend: CacheStorageBackend = idbBackend, prefix = 'fogguard:cache:') {
    this.backend = backend;
    this.prefix = prefix;
  }

  private toStorageKey(key: string): string {
    return `${this.prefix}${key}`;
  }

  public async read<T>(key: string): Promise<CacheEntry<T> | undefined> {
    try {
      return await this.backend.get<T>(this.toStorageKey(key));
    } catch {
      return undefined;
    }
  }

  public async write<T>(
    key: string,
    data: T,
    fetchedAt = new Date().toISOString(),
  ): Promise<CacheEntry<T>> {
    const entry: CacheEntry<T> = {
      data,
      fetched_at: fetchedAt,
      key,
    };
    try {
      await this.backend.set(this.toStorageKey(key), entry);
    } catch {
      // Ignore IndexedDB quota/private-mode failures so live responses still resolve.
    }
    return entry;
  }

  public async remove(key: string): Promise<void> {
    try {
      await this.backend.del(this.toStorageKey(key));
    } catch {
      // Ignore storage deletion errors.
    }
  }
}

export const cacheStore = new CacheStore();
