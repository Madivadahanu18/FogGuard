import { useState } from 'react';
import clsx from 'clsx';
import {
  AlertTriangle,
  CarFront,
  CloudFog,
  Construction,
  Mic,
  PawPrint,
  ShieldAlert,
} from 'lucide-react';
import type { ReportCategory } from '@/lib/speech/voiceReport';
import type { FogLevel } from '@/types/domain';

interface OneTapReportSheetProps {
  submitting: boolean;
  gpsBlockedReason?: string;
  rateLimitRemaining: number;
  rateLimitMessage?: string;
  voiceSupported: boolean;
  listeningVoice: boolean;
  initialFogOpen?: boolean;
  initialFogVisibility?: FogLevel;
  onSubmitReport: (payload: {
    type: ReportCategory;
    visibility_class?: FogLevel;
    note?: string;
  }) => Promise<void>;
  onVoiceReport: () => Promise<void>;
}

const REPORT_BUTTONS: Array<{
  type: ReportCategory;
  label: string;
  icon: typeof CloudFog;
  accent: string;
}> = [
  {
    type: 'fog',
    label: 'Fog',
    icon: CloudFog,
    accent: 'border-amber-400 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30',
  },
  {
    type: 'accident',
    label: 'Accident',
    icon: AlertTriangle,
    accent: 'border-red-400 bg-red-600/25 text-red-100 hover:bg-red-600/40',
  },
  {
    type: 'stopped_vehicle',
    label: 'Stopped vehicle',
    icon: CarFront,
    accent: 'border-orange-400 bg-orange-600/25 text-orange-100 hover:bg-orange-600/40',
  },
  {
    type: 'obstacle',
    label: 'Obstacle',
    icon: Construction,
    accent: 'border-yellow-400 bg-yellow-500/20 text-yellow-100 hover:bg-yellow-500/30',
  },
  {
    type: 'animal',
    label: 'Animal',
    icon: PawPrint,
    accent: 'border-sky-400 bg-sky-600/20 text-sky-100 hover:bg-sky-600/35',
  },
];

const VISIBILITY_OPTIONS: Array<{ value: FogLevel; label: string }> = [
  { value: 'very_dense', label: '< 50 m' },
  { value: 'dense', label: '50–200 m' },
  { value: 'moderate', label: '200–500 m' },
];

export function OneTapReportSheet({
  submitting,
  gpsBlockedReason,
  rateLimitRemaining,
  rateLimitMessage,
  voiceSupported,
  listeningVoice,
  initialFogOpen = false,
  initialFogVisibility,
  onSubmitReport,
  onVoiceReport,
}: OneTapReportSheetProps) {
  const [fogExpanded, setFogExpanded] = useState(initialFogOpen);
  const [selectedVisibility, setSelectedVisibility] = useState<FogLevel | undefined>(
    initialFogVisibility,
  );
  const [note, setNote] = useState('');

  const blocked = Boolean(gpsBlockedReason) || rateLimitRemaining === 0;

  const handleTapButton = async (type: ReportCategory) => {
    if (type === 'fog') {
      setFogExpanded((prev) => !prev);
      return;
    }
    await onSubmitReport({
      type,
      note: note.trim() || undefined,
    });
    setNote('');
  };

  const handleSubmitFog = async (visibilityClass?: FogLevel) => {
    await onSubmitReport({
      type: 'fog',
      visibility_class: visibilityClass ?? selectedVisibility,
      note: note.trim() || undefined,
    });
    setFogExpanded(false);
    setSelectedVisibility(undefined);
    setNote('');
  };

  return (
    <section
      aria-label="One-tap hazard reporting"
      className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-white">One-Tap Report</h2>
          <p className="text-xs text-slate-300">
            Reports remaining this 10 min window: <strong>{rateLimitRemaining} / 5</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onVoiceReport()}
          disabled={submitting || listeningVoice || blocked}
          data-testid="report-voice-btn"
          className="inline-flex min-h-[56px] items-center gap-2 rounded-xl border-2 border-amber-300 bg-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50"
        >
          <Mic className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>
            {listeningVoice
              ? 'Listening…'
              : voiceSupported
                ? 'Voice report'
                : 'Voice unavailable (tap below)'}
          </span>
        </button>
      </div>

      {gpsBlockedReason ? (
        <div
          role="alert"
          data-testid="gps-accuracy-warning"
          className="mt-3 flex items-start gap-2.5 rounded-xl border border-red-500 bg-red-950/70 p-3 text-sm font-medium text-red-100"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-300" aria-hidden="true" />
          <span>{gpsBlockedReason}</span>
        </div>
      ) : null}

      {rateLimitMessage ? (
        <div
          role="alert"
          data-testid="rate-limit-warning"
          className="mt-3 rounded-xl border border-amber-500 bg-amber-950/60 p-3 text-sm font-medium text-amber-100"
        >
          {rateLimitMessage}
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {REPORT_BUTTONS.map((btn) => {
          const Icon = btn.icon;
          const isFogOpen = btn.type === 'fog' && fogExpanded;
          return (
            <button
              key={btn.type}
              type="button"
              disabled={submitting || blocked}
              onClick={() => void handleTapButton(btn.type)}
              data-testid={`report-btn-${btn.type}`}
              aria-expanded={btn.type === 'fog' ? fogExpanded : undefined}
              className={clsx(
                'flex min-h-[64px] items-center justify-center gap-2.5 rounded-2xl border-2 px-4 py-3 text-base font-extrabold transition-colors disabled:opacity-45',
                btn.accent,
                isFogOpen && 'ring-2 ring-amber-300',
              )}
            >
              <Icon className="h-6 w-6 shrink-0" aria-hidden="true" />
              <span>{btn.label}</span>
            </button>
          );
        })}
      </div>

      {fogExpanded ? (
        <div
          data-testid="fog-visibility-picker"
          className="mt-4 rounded-xl border border-amber-500/50 bg-slate-950/90 p-4"
        >
          <p className="text-sm font-bold text-amber-200">
            Optional visibility estimate (tap to submit fog report):
          </p>
          <div className="mt-3 flex flex-wrap gap-2.5">
            {VISIBILITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={submitting || blocked}
                onClick={() => {
                  setSelectedVisibility(opt.value);
                  void handleSubmitFog(opt.value);
                }}
                data-testid={`fog-vis-${opt.value}`}
                className={clsx(
                  'min-h-[48px] rounded-xl border px-4 py-2 text-sm font-bold',
                  selectedVisibility === opt.value
                    ? 'border-amber-200 bg-amber-400 text-slate-950 ring-2 ring-amber-200'
                    : 'border-amber-400/70 bg-amber-500/20 text-amber-100 hover:bg-amber-500/35',
                )}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              disabled={submitting || blocked}
              onClick={() => void handleSubmitFog(undefined)}
              data-testid="fog-vis-skip"
              className="min-h-[48px] rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 text-sm font-bold text-slate-100 hover:bg-slate-700"
            >
              Submit without estimate
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-4">
        <label htmlFor="report-note-input" className="block text-xs font-semibold text-slate-300">
          Optional short note (for stationary passengers/stops)
        </label>
        <input
          id="report-note-input"
          type="text"
          maxLength={140}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Zero visibility near toll plaza exit"
          className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500"
        />
      </div>
    </section>
  );
}
