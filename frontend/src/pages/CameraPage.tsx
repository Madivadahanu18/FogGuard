import clsx from 'clsx';
import { AlertTriangle, Camera, CameraOff, Flag, Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  mapCameraClassToFogLevel,
  type CameraVisibilityClass,
} from '@/features/camera/fogEstimatorMath';
import { useCameraFogEstimator } from '@/features/camera/useCameraFogEstimator';
import { useAppStore } from '@/store';

const CLASS_BADGE_STYLES: Record<CameraVisibilityClass, string> = {
  'clear-looking': 'border-emerald-400 bg-emerald-950/70 text-emerald-200',
  'light fog': 'border-yellow-400 bg-yellow-950/70 text-yellow-200',
  'moderate fog': 'border-orange-400 bg-orange-950/70 text-orange-200',
  'dense fog': 'border-red-400 bg-red-950/80 text-red-100',
};

export function CameraPage() {
  const navigate = useNavigate();
  const speedKmh = useAppStore((s) => s.speedKmh);
  const { videoRef, active, error, estimate, frameCount, startCamera, stopCamera } =
    useCameraFogEstimator(speedKmh);

  const lockedBySpeed = speedKmh > 10;

  const handleReportAsFog = () => {
    const fogLevel = estimate ? mapCameraClassToFogLevel(estimate.visibilityClass) : 'dense';
    navigate(`/report?prefill=fog&visibility_class=${encodeURIComponent(fogLevel)}`);
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">
          Check visibility with camera
        </h1>
        <p className="mt-1 text-sm text-slate-300">
          On-device Dark Channel Prior + contrast + edge estimator. Runs locally in a Web Worker at
          160×120 every 1 s.
        </p>
      </header>

      <div
        role="alert"
        data-testid="camera-passenger-warning"
        className="flex items-start gap-3 rounded-2xl border-2 border-amber-400 bg-amber-950/70 p-4 text-sm font-bold text-amber-100"
      >
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
        <span>Passenger use or mounted phone only. Do not handle the phone while driving.</span>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2.5 text-xs text-slate-300">
        <Lock className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
        <span>No images are ever uploaded, transmitted, or stored.</span>
      </div>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {!active ? (
            <button
              type="button"
              disabled={lockedBySpeed}
              onClick={() => void startCamera()}
              data-testid="camera-start-btn"
              className="inline-flex min-h-[56px] items-center gap-2.5 rounded-2xl bg-amber-400 px-5 py-3 text-base font-black text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Camera className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>
                {lockedBySpeed ? 'Camera disabled (> 10 km/h)' : 'Start rear camera check'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              data-testid="camera-stop-btn"
              className="inline-flex min-h-[56px] items-center gap-2.5 rounded-2xl border-2 border-red-400 bg-red-600 px-5 py-3 text-base font-black text-white hover:bg-red-500"
            >
              <CameraOff className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Stop camera</span>
            </button>
          )}

          <span className="text-xs text-slate-400">
            Frames analyzed (5-frame smoothed):{' '}
            <strong className="text-slate-200">{frameCount}</strong>
          </span>
        </div>

        {error ? (
          <div className="mt-3 rounded-xl border border-red-500 bg-red-950/60 p-3 text-sm text-red-100">
            {error}
          </div>
        ) : null}

        <div className="mt-4 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="aspect-video w-full object-cover"
          />
        </div>

        {estimate ? (
          <div
            data-testid="camera-estimate-card"
            className="mt-4 space-y-4 rounded-2xl border border-slate-700 bg-slate-950 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Camera estimate — not a measurement
                </span>
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <span
                    className={clsx(
                      'inline-flex rounded-full border px-3.5 py-1 text-base font-black capitalize',
                      CLASS_BADGE_STYLES[estimate.visibilityClass],
                    )}
                  >
                    {estimate.visibilityClass}
                  </span>
                  <span className="text-sm font-bold text-slate-200">
                    Haze score:{' '}
                    <strong className="text-amber-300">{estimate.hazeScore.toFixed(2)}</strong> /
                    1.00
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleReportAsFog}
                data-testid="camera-report-fog-btn"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-extrabold text-slate-950 hover:bg-amber-300"
              >
                <Flag className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Report this as fog</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 border-t border-slate-800 pt-3 text-center text-xs">
              <div className="rounded-xl bg-slate-900 p-2.5">
                <div className="text-slate-400">Dark Channel (top 60%)</div>
                <div className="mt-0.5 text-base font-black text-white">
                  {estimate.dcpScore.toFixed(2)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900 p-2.5">
                <div className="text-slate-400">RMS Contrast</div>
                <div className="mt-0.5 text-base font-black text-white">
                  {estimate.rmsContrast.toFixed(3)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900 p-2.5">
                <div className="text-slate-400">Edge Density</div>
                <div className="mt-0.5 text-base font-black text-white">
                  {(estimate.edgeDensity * 100).toFixed(1)}%
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
