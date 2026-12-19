import { useEffect, useState } from 'react';
import { AlertOctagon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { speakVoiceConfirmation } from '@/lib/speech/voiceReport';
import { useAppStore } from '@/store';

const CRASH_COUNTDOWN_SEC = 30;

export function CrashPromptOverlay() {
  const navigate = useNavigate();
  const crashPromptOpen = useAppStore((s) => s.crashPromptOpen);
  const setCrashPromptOpen = useAppStore((s) => s.setCrashPromptOpen);
  const voiceEnabled = useAppStore((s) => s.voiceEnabled);
  const voiceLang = useAppStore((s) => s.voiceLang);

  const [secondsLeft, setSecondsLeft] = useState(CRASH_COUNTDOWN_SEC);

  useEffect(() => {
    if (!crashPromptOpen) {
      setSecondsLeft(CRASH_COUNTDOWN_SEC);
      return;
    }

    setSecondsLeft(CRASH_COUNTDOWN_SEC);
    speakVoiceConfirmation(
      'Crash impact detected. Are you OK? Tap I am OK within thirty seconds to cancel SOS.',
      voiceLang,
      voiceEnabled,
    );

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setCrashPromptOpen(false);
          navigate('/sos?immediate=1');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [crashPromptOpen, navigate, setCrashPromptOpen, voiceEnabled, voiceLang]);

  if (!crashPromptOpen) {
    return null;
  }

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="crash-prompt-title"
      data-testid="crash-prompt-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center bg-red-950/95 p-6 text-white backdrop-blur"
    >
      <div className="flex w-full max-w-lg flex-col items-center rounded-3xl border-4 border-red-300 bg-red-900 p-6 text-center shadow-2xl sm:p-8">
        <AlertOctagon className="h-16 w-16 text-amber-300" aria-hidden="true" />
        <h1 id="crash-prompt-title" className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">
          Are you OK?
        </h1>
        <p className="mt-2 text-base font-medium text-red-100">
          Severe impact and sudden stop detected. Opening SOS screen in:
        </p>

        <div
          data-testid="crash-countdown-seconds"
          className="my-6 text-6xl font-black tabular-nums text-amber-300"
        >
          {secondsLeft}s
        </div>

        <button
          type="button"
          onClick={() => setCrashPromptOpen(false)}
          data-testid="crash-ok-cancel-btn"
          className="min-h-[72px] w-full rounded-2xl border-2 border-white bg-canvas px-6 py-4 text-xl font-black uppercase tracking-wide text-pine shadow-xl transition-colors hover:bg-leaf"
        >
          I am OK — Cancel SOS
        </button>

        <button
          type="button"
          onClick={() => {
            setCrashPromptOpen(false);
            navigate('/sos?immediate=1');
          }}
          className="mt-3 min-h-[48px] w-full rounded-xl border border-red-200 bg-red-700 px-4 py-2 text-sm font-bold text-white hover:bg-red-600"
        >
          Open SOS Now
        </button>
      </div>
    </div>
  );
}
