import { demoProvider } from '@/lib/api/DemoProvider';
import { liveProvider } from '@/lib/api/LiveProvider';
import type { DataProvider } from '@/lib/api/DataProvider';
import { useAppStore } from '@/store';
import type { AppMode } from '@/types/domain';

export function selectProvider(mode: AppMode): DataProvider {
  return mode === 'demo' ? demoProvider : liveProvider;
}

export function useProvider(): DataProvider {
  const mode = useAppStore((state) => state.mode);
  return selectProvider(mode);
}
