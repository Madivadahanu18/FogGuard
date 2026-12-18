import { useEffect, useState } from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

export function useWakeLock(active: boolean) {
  const [supported] = useState(() => typeof navigator !== 'undefined' && 'wakeLock' in navigator);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (!active || !supported) {
      setLocked(false);
      return;
    }

    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        const nav = navigator as unknown as NavigatorWithWakeLock;
        if (!nav.wakeLock) {
          return;
        }
        const next = await nav.wakeLock.request('screen');
        if (cancelled) {
          await next.release();
          return;
        }
        sentinel = next;
        setLocked(true);
        next.addEventListener?.('release', () => {
          if (!cancelled) {
            setLocked(false);
          }
        });
      } catch {
        if (!cancelled) {
          setLocked(false);
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !cancelled) {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (sentinel && !sentinel.released) {
        void sentinel.release().catch(() => undefined);
      }
      setLocked(false);
    };
  }, [active, supported]);

  return { supported, locked };
}
