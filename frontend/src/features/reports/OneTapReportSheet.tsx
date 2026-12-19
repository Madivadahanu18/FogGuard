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
    accent: 'border-pine/40 bg-canvas text-pine hover:bg-leaf/50',
  },
  {
    type: 'accident',
    label: 'Accident',
    icon: AlertTriangle,
    accent: 'border-red-700 bg-red-600 text-white hover:bg-red-500',
  },
  {
    type: 'stopped_vehicle',
    label: 'Stopped vehicle',
    icon: CarFront,
    accent: 'border-pine/40 bg-canvas text-pine hover:bg-leaf/50',
  },
  {
    type: 'obstacle',
    label: 'Obstacle',
    icon: Construction,
    accent: 'border-pine/40 bg-canvas text-pine hover:bg-leaf/50',
  },
  {
    type: 'animal',
    label: 'Animal',
    icon: PawPrint,
    accent: 'border-pine/40 bg-canvas text-pine hover:bg-leaf/50',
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
      className="rounded-xl border border-leaf/70 bg-card p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-pine">One-Tap Report</h2>
          <p className="text-xs text-muted">
            Reports remaining this 10 min window: <strong className="text-ink">{rateLimitRemaining} / 5</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onVoiceReport()}
          disabled={submitting || listeningVoice || blocked}
          data-testid="report-voice-btn"
          className="inline-flex min-h-[56px] items-center gap-2 rounded-xl bg-moss px-4 py-2.5 text-sm font-black text-ink transition-colors hover:bg-pine hover:text-canvas disabled:bg-linen disabled:text-muted/60"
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
          className="mt-3 flex items-start gap-2.5 rounded-xl border-2 border-red-700 bg-canvas p-3 text-sm font-medium text-ink"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
          <span>{gpsBlockedReason}</span>
        </div>
      ) : null}

      {rateLimitMessage ? (
        <div
          role="alert"
          data-testid="rate-limit-warning"
          className="mt-3 rounded-xl border border-amber-600 bg-canvas p-3 text-sm font-medium text-ink"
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
                'flex min-h-[64px] items-center justify-center gap-2.5 rounded-2xl border-2 px-4 py-3 text-base font-extrabold transition-colors disabled:border-linen disabled:bg-linen disabled:text-muted/60',
                btn.accent,
                isFogOpen && 'ring-2 ring-pine',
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
          className="mt-4 rounded-xl border border-leaf bg-leaf/40 p-4"
        >
          <p className="text-sm font-bold text-pine">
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
                  'min-h-[48px] rounded-xl border px-4 py-2 text-sm font-bold transition-colors disabled:border-linen disabled:bg-linen disabled:text-muted/60',
                  selectedVisibility === opt.value
                    ? 'border-pine bg-moss text-ink ring-2 ring-pine'
                    : 'border-pine/40 bg-canvas text-pine hover:bg-leaf/60',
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
              className="min-h-[48px] rounded-xl border border-pine/40 bg-canvas px-4 py-2 text-sm font-bold text-pine transition-colors hover:bg-leaf/60 disabled:border-linen disabled:bg-linen disabled:text-muted/60"
            >
              Submit without estimate
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-4">
        <label htmlFor="report-note-input" className="block text-xs font-semibold text-muted">
          Optional short note (for stationary passengers/stops)
        </label>
        <input
          id="report-note-input"
          type="text"
          maxLength={140}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Zero visibility near toll plaza exit"
          className="mt-1.5 w-full rounded-xl border border-moss/60 bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted"
        />
      </div>
    </section>
  );
}
