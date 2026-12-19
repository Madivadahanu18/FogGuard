import { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { RotateCcw, Sliders, Upload } from 'lucide-react';
import {
  FOG_ESTIMATOR_CONFIG,
  type FogEstimatorConfig,
  type FrameEstimate,
} from '@/features/camera/fogEstimatorMath';
import { useFogWorker } from '@/features/camera/useCameraFogEstimator';

interface SampleItem {
  id: string;
  name: string;
  previewUrl: string;
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  estimate: FrameEstimate;
}

export function CameraCalibrationPage() {
  const { analyzeRgba } = useFogWorker();
  const [config, setConfig] = useState<FogEstimatorConfig>(() => ({
    ...FOG_ESTIMATOR_CONFIG,
    weights: { ...FOG_ESTIMATOR_CONFIG.weights },
    classThresholds: { ...FOG_ESTIMATOR_CONFIG.classThresholds },
  }));
  const [samples, setSamples] = useState<SampleItem[]>([]);
  const previewUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  const decodeImageToRgba = useCallback(
    async (file: File): Promise<{ previewUrl: string; rgba: Uint8ClampedArray }> => {
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.push(previewUrl);

      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = FOG_ESTIMATOR_CONFIG.frameWidth;
      canvas.height = FOG_ESTIMATOR_CONFIG.frameHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        throw new Error('2D canvas unavailable');
      }
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return { previewUrl, rgba: imageData.data };
    },
    [],
  );

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const nextSamples: SampleItem[] = [];

    for (const file of Array.from(files)) {
      const { previewUrl, rgba } = await decodeImageToRgba(file);
      const estimate = await analyzeRgba(
        rgba,
        FOG_ESTIMATOR_CONFIG.frameWidth,
        FOG_ESTIMATOR_CONFIG.frameHeight,
        config,
      );
      nextSamples.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        previewUrl,
        rgba,
        width: FOG_ESTIMATOR_CONFIG.frameWidth,
        height: FOG_ESTIMATOR_CONFIG.frameHeight,
        estimate,
      });
    }

    setSamples((prev) => [...nextSamples, ...prev]);
  };

  const recomputeWithConfig = async (nextConfig: FogEstimatorConfig) => {
    setConfig(nextConfig);
    if (samples.length === 0) return;
    const updated = await Promise.all(
      samples.map(async (sample) => ({
        ...sample,
        estimate: await analyzeRgba(sample.rgba, sample.width, sample.height, nextConfig),
      })),
    );
    setSamples(updated);
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <header>
        <span className="rounded-md border border-pine/30 bg-leaf/60 px-2.5 py-1 font-mono text-xs text-pine">
          /admin/camera-test
        </span>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-pine">
          Camera Fog Estimator Calibration
        </h1>
        <p className="mt-1 text-sm text-muted">
          Upload sample photos locally (nothing leaves your browser) to inspect Dark Channel Prior,
          RMS contrast, Sobel edge density, and calibrate thresholds.
        </p>
      </header>

      <section className="rounded-xl border border-leaf/70 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-xl bg-moss px-4 py-2 text-sm font-extrabold text-ink transition-colors hover:bg-pine hover:text-canvas">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Select sample images</span>
            <input
              type="file"
              accept="image/*"
              multiple
              data-testid="calibration-file-input"
              onChange={(e) => void handleFilesSelected(e.target.files)}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            onClick={() =>
              void recomputeWithConfig({
                ...FOG_ESTIMATOR_CONFIG,
                weights: { ...FOG_ESTIMATOR_CONFIG.weights },
                classThresholds: { ...FOG_ESTIMATOR_CONFIG.classThresholds },
              })
            }
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-pine/40 bg-canvas px-3.5 py-2 text-xs font-bold text-pine transition-colors hover:bg-leaf/50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset defaults</span>
          </button>
        </div>

        <div className="mt-4 grid gap-3 border-t border-linen pt-4 sm:grid-cols-3">
          <div>
            <label className="flex items-center justify-between text-xs font-semibold text-ink">
              <span className="inline-flex items-center gap-1">
                <Sliders className="h-3.5 w-3.5 text-pine" aria-hidden="true" /> Light fog min
              </span>
              <span>{config.classThresholds.lightFogMin.toFixed(2)}</span>
            </label>
            <input
              type="range"
              min={0.1}
              max={0.6}
              step={0.01}
              value={config.classThresholds.lightFogMin}
              onChange={(e) =>
                void recomputeWithConfig({
                  ...config,
                  classThresholds: {
                    ...config.classThresholds,
                    lightFogMin: Number(e.target.value),
                  },
                })
              }
              className="mt-1 w-full accent-pine"
            />
          </div>

          <div>
            <label className="flex items-center justify-between text-xs font-semibold text-ink">
              <span>Moderate fog min</span>
              <span>{config.classThresholds.moderateFogMin.toFixed(2)}</span>
            </label>
            <input
              type="range"
              min={0.25}
              max={0.8}
              step={0.01}
              value={config.classThresholds.moderateFogMin}
              onChange={(e) =>
                void recomputeWithConfig({
                  ...config,
                  classThresholds: {
                    ...config.classThresholds,
                    moderateFogMin: Number(e.target.value),
                  },
                })
              }
              className="mt-1 w-full accent-pine"
            />
          </div>

          <div>
            <label className="flex items-center justify-between text-xs font-semibold text-ink">
              <span>Dense fog min</span>
              <span>{config.classThresholds.denseFogMin.toFixed(2)}</span>
            </label>
            <input
              type="range"
              min={0.4}
              max={0.95}
              step={0.01}
              value={config.classThresholds.denseFogMin}
              onChange={(e) =>
                void recomputeWithConfig({
                  ...config,
                  classThresholds: {
                    ...config.classThresholds,
                    denseFogMin: Number(e.target.value),
                  },
                })
              }
              className="mt-1 w-full accent-pine"
            />
          </div>
        </div>
      </section>

      {samples.length === 0 ? (
        <div className="rounded-xl border border-dashed border-moss/60 bg-card p-8 text-center text-sm text-muted">
          Upload one or more low-haze and foggy road photos to compare their scores side by side.
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2" data-testid="calibration-results">
          {samples.map((item) => (
            <li
              key={item.id}
              className="overflow-hidden rounded-xl border border-leaf/70 bg-card shadow-sm"
            >
              <img
                src={item.previewUrl}
                alt={item.name}
                className="h-44 w-full bg-canvas object-cover"
              />
              <div className="space-y-2 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold text-ink">{item.name}</span>
                  <span
                    className={clsx(
                      'shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-extrabold capitalize',
                      item.estimate.visibilityClass === 'dense fog'
                        ? 'border-red-400 bg-red-950 text-red-200'
                        : item.estimate.visibilityClass === 'moderate fog'
                          ? 'border-orange-400 bg-orange-950 text-orange-200'
                          : item.estimate.visibilityClass === 'light fog'
                            ? 'border-yellow-400 bg-yellow-950 text-yellow-200'
                            : 'border-emerald-400 bg-emerald-950 text-emerald-200',
                    )}
                  >
                    {item.estimate.visibilityClass}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center text-xs">
                  <div className="rounded-lg border border-linen bg-canvas p-2">
                    <div className="text-muted">Score</div>
                    <div className="font-black text-pine">
                      {item.estimate.hazeScore.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-linen bg-canvas p-2">
                    <div className="text-muted">DCP</div>
                    <div className="font-bold text-ink">{item.estimate.dcpScore.toFixed(2)}</div>
                  </div>
                  <div className="rounded-lg border border-linen bg-canvas p-2">
                    <div className="text-muted">RMS</div>
                    <div className="font-bold text-ink">
                      {item.estimate.rmsContrast.toFixed(3)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-linen bg-canvas p-2">
                    <div className="text-muted">Edges</div>
                    <div className="font-bold text-ink">
                      {(item.estimate.edgeDensity * 100).toFixed(1)}%
                    </div>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
