import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as unknown as { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true
  );
}

export function InstallPromptBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [showIosHint] = useState(() => isIosDevice() && !isStandaloneMode());

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (dismissed || isStandaloneMode()) {
    return null;
  }

  if (!deferredPrompt && !showIosHint) {
    return null;
  }

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  return (
    <div
      data-testid="install-prompt-banner"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-100 sm:px-5"
    >
      {deferredPrompt ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-slate-200">
            Install FogGuard for offline highway access
          </span>
          <button
            type="button"
            onClick={() => void handleInstallClick()}
            data-testid="install-fogguard-btn"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Install FogGuard</span>
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-slate-200">
          <Share className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          <span>
            iPhone/iPad: tap <strong>Share</strong> then <strong>Add to Home Screen</strong> to
            install FogGuard.
          </span>
        </div>
      )}

      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss install hint"
        className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
