import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeFrameRgba,
  FOG_ESTIMATOR_CONFIG,
  HazeSmoother,
  mapCameraClassToFogLevel,
} from '@/features/camera/fogEstimatorMath';

function makeClearTestRgba(width = 160, height = 120): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      // High-contrast checkerboard + dark trees/road stripes with bright sky patches
      const block = ((Math.floor(x / 12) + Math.floor(y / 12)) & 1) === 0;
      if (block) {
        buf[idx] = 20;
        buf[idx + 1] = 35;
        buf[idx + 2] = 15;
      } else {
        buf[idx] = 225;
        buf[idx + 1] = 235;
        buf[idx + 2] = 250;
      }
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

function makeFoggyTestRgba(width = 160, height = 120): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      // Dense uniform airlight veil with very weak gradients
      const subtle = Math.round(Math.sin(x * 0.05) * 4);
      buf[idx] = 205 + subtle;
      buf[idx + 1] = 210 + subtle;
      buf[idx + 2] = 215 + subtle;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

test('analyzeFrameRgba scores foggy image clearly higher than a clear high-contrast image', () => {
  const clearResult = analyzeFrameRgba(makeClearTestRgba(), 160, 120);
  const foggyResult = analyzeFrameRgba(makeFoggyTestRgba(), 160, 120);

  assert.equal(clearResult.visibilityClass, 'clear-looking');
  assert.equal(foggyResult.visibilityClass, 'dense fog');
  assert.ok(foggyResult.hazeScore > clearResult.hazeScore + 0.5);
  assert.ok(foggyResult.dcpScore > clearResult.dcpScore);
  assert.ok(foggyResult.rmsContrast < clearResult.rmsContrast);
  assert.ok(foggyResult.edgeDensity < clearResult.edgeDensity);
});

test('HazeSmoother averages over the last 5 frames', () => {
  const smoother = new HazeSmoother(FOG_ESTIMATOR_CONFIG.smoothingWindow);
  const samples = [0.2, 0.2, 0.2, 0.2, 0.2, 0.9];
  let latest = smoother.push({
    hazeScore: 0.2,
    dcpScore: 0.1,
    rmsContrast: 0.2,
    edgeDensity: 0.2,
    visibilityClass: 'clear-looking',
  });
  for (let i = 1; i < samples.length; i += 1) {
    latest = smoother.push({
      hazeScore: samples[i],
      dcpScore: 0.5,
      rmsContrast: 0.1,
      edgeDensity: 0.1,
      visibilityClass: 'clear-looking',
    });
  }
  // Last 5 samples: [0.2, 0.2, 0.2, 0.2, 0.9] -> avg = 0.34 -> clear-looking
  assert.ok(Math.abs(latest.hazeScore - 0.34) < 0.001);
  assert.equal(latest.visibilityClass, 'clear-looking');
  assert.equal(mapCameraClassToFogLevel('dense fog'), 'dense');
  assert.equal(mapCameraClassToFogLevel('moderate fog'), 'moderate');
});
