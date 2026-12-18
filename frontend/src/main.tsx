import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from '@/app/App';
import { useToastStore } from '@/store';
import '@/styles/index.css';

async function enableMockingIfDev(): Promise<void> {
  if (import.meta.env.DEV && import.meta.env.VITE_USE_MOCKS === 'true') {
    const { worker } = await import('@/mocks/browser');
    await worker.start({ onUnhandledRequest: 'bypass' });
  }
}

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    useToastStore.getState().pushToast({
      title: 'Update available — reload',
      description: 'A newer version of FogGuard is ready.',
      variant: 'info',
      durationMs: 0,
      action: {
        label: 'Reload',
        onClick: () => {
          void updateSW(true);
        },
      },
    });
  },
});

void enableMockingIfDev().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
