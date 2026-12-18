import { useCallback, useEffect, useState } from 'react';
import type { DataProvider } from '@/lib/api';
import { offlineReportQueue, type QueuedReportItem } from '@/lib/cache/offlineReportQueue';
import { useAppStore, useToastStore } from '@/store';
import type { CreateReportInput, Report } from '@/types/domain';

export function useOfflineReportSync(
  provider: DataProvider,
  onSyncedReports?: (sent: Report[]) => void,
) {
  const isOnline = useAppStore((s) => s.isOnline);
  const pushToast = useToastStore((s) => s.pushToast);
  const [queuedItems, setQueuedItems] = useState<QueuedReportItem[]>([]);

  const refreshQueue = useCallback(async () => {
    const items = await offlineReportQueue.list();
    setQueuedItems(items);
  }, []);

  const flushQueue = useCallback(async () => {
    const sent: Report[] = [];
    const { sentCount, remaining } = await offlineReportQueue.flush(async (input) => {
      const created = await provider.createReport(input);
      sent.push(created);
      return created;
    });
    setQueuedItems(remaining);
    if (sentCount > 0) {
      onSyncedReports?.(sent);
      pushToast({
        title: `Sent ${sentCount} queued ${sentCount === 1 ? 'report' : 'reports'}`,
        description: 'Offline reports are now live.',
        variant: 'success',
      });
    }
  }, [onSyncedReports, provider, pushToast]);

  const enqueueReport = useCallback(
    async (input: CreateReportInput) => {
      const next = await offlineReportQueue.enqueue(input);
      setQueuedItems(next);
      pushToast({
        title: 'Queued — will send when online',
        description: 'Stored locally in IndexedDB until your connection returns.',
        variant: 'warning',
      });
    },
    [pushToast],
  );

  useEffect(() => {
    void refreshQueue();
  }, [refreshQueue]);

  useEffect(() => {
    if (isOnline) {
      void flushQueue();
    }
  }, [flushQueue, isOnline]);

  return {
    queuedItems,
    enqueueReport,
    flushQueue,
    refreshQueue,
  };
}
