import { get, set } from 'idb-keyval';
import type { CreateReportInput } from '@/types/domain';

export interface QueuedReportItem {
  queueId: string;
  input: CreateReportInput;
  queuedAt: string;
}

export interface QueueStorageAdapter {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
}

const idbQueueStorage: QueueStorageAdapter = {
  get: <T>(key: string) => get<T>(key),
  set: <T>(key: string, value: T) => set(key, value),
};

export function createMemoryQueueStorage(): QueueStorageAdapter {
  const store = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return store.get(key) as T | undefined;
    },
    async set<T>(key: string, value: T) {
      store.set(key, value);
    },
  };
}

const QUEUE_KEY = 'fogguard:offline_report_queue';

export class OfflineReportQueue {
  private readonly storage: QueueStorageAdapter;
  private flushing = false;

  constructor(storage: QueueStorageAdapter = idbQueueStorage) {
    this.storage = storage;
  }

  public async list(): Promise<QueuedReportItem[]> {
    try {
      const items = await this.storage.get<QueuedReportItem[]>(QUEUE_KEY);
      return Array.isArray(items) ? items : [];
    } catch {
      return [];
    }
  }

  public async enqueue(
    input: CreateReportInput,
    nowIso = new Date().toISOString(),
  ): Promise<QueuedReportItem[]> {
    const existing = await this.list();
    const item: QueuedReportItem = {
      queueId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      input,
      queuedAt: nowIso,
    };
    const next = [...existing, item];
    await this.storage.set(QUEUE_KEY, next);
    return next;
  }

  public async flush(
    sendFn: (input: CreateReportInput) => Promise<unknown>,
  ): Promise<{ sentCount: number; remaining: QueuedReportItem[] }> {
    if (this.flushing) {
      return { sentCount: 0, remaining: await this.list() };
    }
    this.flushing = true;
    try {
      const items = await this.list();
      if (items.length === 0) {
        return { sentCount: 0, remaining: [] };
      }
      const remaining: QueuedReportItem[] = [];
      let sentCount = 0;

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        try {
          await sendFn(item.input);
          sentCount += 1;
        } catch {
          remaining.push(...items.slice(i));
          break;
        }
      }

      await this.storage.set(QUEUE_KEY, remaining);
      return { sentCount, remaining };
    } finally {
      this.flushing = false;
    }
  }
}

export const offlineReportQueue = new OfflineReportQueue();
