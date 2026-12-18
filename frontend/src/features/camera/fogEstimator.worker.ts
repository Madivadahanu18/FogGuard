import {
  analyzeFrameRgba,
  FOG_ESTIMATOR_CONFIG,
  type FogEstimatorConfig,
  type FrameEstimate,
} from '@/features/camera/fogEstimatorMath';

export interface WorkerAnalyzeRequest {
  id: number;
  buffer: ArrayBuffer;
  width: number;
  height: number;
  config?: FogEstimatorConfig;
}

export interface WorkerAnalyzeResponse {
  id: number;
  estimate: FrameEstimate;
}

self.onmessage = (event: MessageEvent<WorkerAnalyzeRequest>) => {
  const { id, buffer, width, height, config } = event.data;
  const rgba = new Uint8ClampedArray(buffer);
  const estimate = analyzeFrameRgba(rgba, width, height, config ?? FOG_ESTIMATOR_CONFIG);
  const response: WorkerAnalyzeResponse = { id, estimate };
  self.postMessage(response);
};
