import type { FogLevel } from '@/types/domain';

export type CameraVisibilityClass = 'clear-looking' | 'light fog' | 'moderate fog' | 'dense fog';

export interface FogEstimatorConfig {
  frameWidth: number;
  frameHeight: number;
  dcpPatchRadius: number;
  dcpTopRatio: number;
  sobelEdgeThreshold: number;
  contrastReference: number;
  edgeDensityReference: number;
  weights: {
    dcp: number;
    lowContrast: number;
    lowEdgeDensity: number;
  };
  smoothingWindow: number;
  classThresholds: {
    lightFogMin: number;
    moderateFogMin: number;
    denseFogMin: number;
  };
}

export const FOG_ESTIMATOR_CONFIG: FogEstimatorConfig = {
  frameWidth: 160,
  frameHeight: 120,
  dcpPatchRadius: 3, // 7x7 patch
  dcpTopRatio: 0.6,
  sobelEdgeThreshold: 0.22,
  contrastReference: 0.22,
  edgeDensityReference: 0.25,
  weights: {
    dcp: 0.45,
    lowContrast: 0.3,
    lowEdgeDensity: 0.25,
  },
  smoothingWindow: 5,
  classThresholds: {
    lightFogMin: 0.35,
    moderateFogMin: 0.55,
    denseFogMin: 0.75,
  },
};

export interface FrameEstimate {
  hazeScore: number;
  dcpScore: number;
  rmsContrast: number;
  edgeDensity: number;
  visibilityClass: CameraVisibilityClass;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function classifyHazeScore(
  score: number,
  config: FogEstimatorConfig = FOG_ESTIMATOR_CONFIG,
): CameraVisibilityClass {
  if (score >= config.classThresholds.denseFogMin) return 'dense fog';
  if (score >= config.classThresholds.moderateFogMin) return 'moderate fog';
  if (score >= config.classThresholds.lightFogMin) return 'light fog';
  return 'clear-looking';
}

export function mapCameraClassToFogLevel(cls: CameraVisibilityClass): FogLevel {
  switch (cls) {
    case 'dense fog':
      return 'dense';
    case 'moderate fog':
      return 'moderate';
    case 'light fog':
      return 'mist';
    case 'clear-looking':
      return 'none_reported';
  }
}

export function analyzeFrameRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: FogEstimatorConfig = FOG_ESTIMATOR_CONFIG,
): FrameEstimate {
  const pixelCount = width * height;
  if (pixelCount === 0 || rgba.length < pixelCount * 4) {
    return {
      hazeScore: 0,
      dcpScore: 0,
      rmsContrast: 0,
      edgeDensity: 0,
      visibilityClass: 'clear-looking',
    };
  }

  const luminance = new Float32Array(pixelCount);
  const minRgb = new Float32Array(pixelCount);

  let lumSum = 0;
  for (let i = 0; i < pixelCount; i += 1) {
    const off = i * 4;
    const r = rgba[off] / 255;
    const g = rgba[off + 1] / 255;
    const b = rgba[off + 2] / 255;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    luminance[i] = lum;
    minRgb[i] = Math.min(r, g, b);
    lumSum += lum;
  }

  // 1. Dark Channel Prior over top 60% using separable 7x7 min filter
  const topRows = Math.max(1, Math.floor(height * config.dcpTopRatio));
  const radius = Math.max(0, config.dcpPatchRadius);
  const horizMin = new Float32Array(width * topRows);

  for (let y = 0; y < topRows; y += 1) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x += 1) {
      let m = 1;
      const xStart = Math.max(0, x - radius);
      const xEnd = Math.min(width - 1, x + radius);
      for (let kx = xStart; kx <= xEnd; kx += 1) {
        const val = minRgb[rowOffset + kx];
        if (val < m) m = val;
      }
      horizMin[rowOffset + x] = m;
    }
  }

  let dcpSum = 0;
  for (let y = 0; y < topRows; y += 1) {
    const yStart = Math.max(0, y - radius);
    const yEnd = Math.min(topRows - 1, y + radius);
    for (let x = 0; x < width; x += 1) {
      let m = 1;
      for (let ky = yStart; ky <= yEnd; ky += 1) {
        const val = horizMin[ky * width + x];
        if (val < m) m = val;
      }
      dcpSum += m;
    }
  }
  const dcpScore = clamp01(dcpSum / (width * topRows));

  // 2. RMS contrast of luminance
  const meanLum = lumSum / pixelCount;
  let sqDiffSum = 0;
  for (let i = 0; i < pixelCount; i += 1) {
    const d = luminance[i] - meanLum;
    sqDiffSum += d * d;
  }
  const rmsContrast = Math.sqrt(sqDiffSum / pixelCount);

  // 3. Sobel edge density
  let edgeCount = 0;
  const interiorPixels = Math.max(1, (width - 2) * (height - 2));
  if (width >= 3 && height >= 3) {
    for (let y = 1; y < height - 1; y += 1) {
      const rPrev = (y - 1) * width;
      const rCurr = y * width;
      const rNext = (y + 1) * width;
      for (let x = 1; x < width - 1; x += 1) {
        const tl = luminance[rPrev + x - 1];
        const tc = luminance[rPrev + x];
        const tr = luminance[rPrev + x + 1];
        const ml = luminance[rCurr + x - 1];
        const mr = luminance[rCurr + x + 1];
        const bl = luminance[rNext + x - 1];
        const bc = luminance[rNext + x];
        const br = luminance[rNext + x + 1];

        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        const mag = Math.sqrt(gx * gx + gy * gy);
        if (mag > config.sobelEdgeThreshold) {
          edgeCount += 1;
        }
      }
    }
  }
  const edgeDensity = clamp01(edgeCount / interiorPixels);

  const lowContrastScore = clamp01(1 - rmsContrast / config.contrastReference);
  const lowEdgeScore = clamp01(1 - edgeDensity / config.edgeDensityReference);
  const totalWeight =
    config.weights.dcp + config.weights.lowContrast + config.weights.lowEdgeDensity || 1;

  const hazeScore = clamp01(
    (config.weights.dcp * dcpScore +
      config.weights.lowContrast * lowContrastScore +
      config.weights.lowEdgeDensity * lowEdgeScore) /
      totalWeight,
  );

  return {
    hazeScore: Number(hazeScore.toFixed(4)),
    dcpScore: Number(dcpScore.toFixed(4)),
    rmsContrast: Number(rmsContrast.toFixed(4)),
    edgeDensity: Number(edgeDensity.toFixed(4)),
    visibilityClass: classifyHazeScore(hazeScore, config),
  };
}

export class HazeSmoother {
  private readonly windowSize: number;
  private readonly scores: number[] = [];

  constructor(windowSize = FOG_ESTIMATOR_CONFIG.smoothingWindow) {
    this.windowSize = Math.max(1, windowSize);
  }

  public reset(): void {
    this.scores.length = 0;
  }

  public push(
    estimate: FrameEstimate,
    config: FogEstimatorConfig = FOG_ESTIMATOR_CONFIG,
  ): FrameEstimate {
    this.scores.push(estimate.hazeScore);
    if (this.scores.length > this.windowSize) {
      this.scores.shift();
    }
    const avg = this.scores.reduce((acc, v) => acc + v, 0) / this.scores.length;
    const smoothedScore = Number(avg.toFixed(4));
    return {
      ...estimate,
      hazeScore: smoothedScore,
      visibilityClass: classifyHazeScore(smoothedScore, config),
    };
  }
}
