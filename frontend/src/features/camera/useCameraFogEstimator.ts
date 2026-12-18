import { useCallback, useEffect, useRef, useState } from 'react';
import {
  analyzeFrameRgba,
  FOG_ESTIMATOR_CONFIG,
  HazeSmoother,
  type FogEstimatorConfig,
  type FrameEstimate,
} from '@/features/camera/fogEstimatorMath';
import type {
  WorkerAnalyzeRequest,
  WorkerAnalyzeResponse,
} from '@/features/camera/fogEstimator.worker';

export function useFogWorker() {
  const workerRef = useRef<Worker | null>(null);
  const nextIdRef = useRef(1);
  const pendingRef = useRef(new Map<number, (estimate: FrameEstimate) => void>());

  useEffect(() => {
    if (typeof Worker === 'undefined') {
      return;
    }
    const worker = new Worker(new URL('./fogEstimator.worker.ts', import.meta.url), {
      type: 'module',
    });
    const pendingMap = pendingRef.current;

    worker.onmessage = (event: MessageEvent<WorkerAnalyzeResponse>) => {
      const resolver = pendingMap.get(event.data.id);
      if (resolver) {
        pendingMap.delete(event.data.id);
        resolver(event.data.estimate);
      }
    };

    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
      pendingMap.clear();
    };
  }, []);

  const analyzeRgba = useCallback(
    (
      rgba: Uint8ClampedArray,
      width: number,
      height: number,
      config: FogEstimatorConfig = FOG_ESTIMATOR_CONFIG,
    ): Promise<FrameEstimate> => {
      const worker = workerRef.current;
      if (!worker) {
        return Promise.resolve(analyzeFrameRgba(rgba, width, height, config));
      }

      const id = nextIdRef.current++;
      const copy = new Uint8ClampedArray(rgba);
      return new Promise((resolve) => {
        pendingRef.current.set(id, resolve);
        const message: WorkerAnalyzeRequest = {
          id,
          buffer: copy.buffer,
          width,
          height,
          config,
        };
        worker.postMessage(message, [copy.buffer]);
      });
    },
    [],
  );

  return { analyzeRgba };
}

export function useCameraFogEstimator(speedKmh: number) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const smootherRef = useRef<HazeSmoother | null>(null);
  if (!smootherRef.current) {
    smootherRef.current = new HazeSmoother(FOG_ESTIMATOR_CONFIG.smoothingWindow);
  }

  const { analyzeRgba } = useFogWorker();
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<FrameEstimate | null>(null);
  const [frameCount, setFrameCount] = useState(0);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    if (speedKmh > 10) {
      setError('Camera check disabled while driving above 10 km/h.');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Camera API is not supported in this browser.');
      return;
    }

    setError(null);
    smootherRef.current?.reset();
    setEstimate(null);
    setFrameCount(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setActive(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Camera access unavailable: ${err.message}`
          : 'Camera permission denied.',
      );
      stopCamera();
    }
  }, [speedKmh, stopCamera]);

  // Stop camera automatically if vehicle starts moving > 10 km/h
  useEffect(() => {
    if (speedKmh > 10 && active) {
      stopCamera();
    }
  }, [active, speedKmh, stopCamera]);

  // Cleanup stream on unmount
  useEffect(() => () => stopCamera(), [stopCamera]);

  // Sample 160x120 frame every 1 s into Web Worker
  useEffect(() => {
    if (!active) return;

    if (!canvasRef.current && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = FOG_ESTIMATOR_CONFIG.frameWidth;
      c.height = FOG_ESTIMATOR_CONFIG.frameHeight;
      canvasRef.current = c;
    }

    let inFlight = false;
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || inFlight || video.readyState < 2) {
        return;
      }

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      inFlight = true;
      ctx.drawImage(video, 0, 0, FOG_ESTIMATOR_CONFIG.frameWidth, FOG_ESTIMATOR_CONFIG.frameHeight);
      const imageData = ctx.getImageData(
        0,
        0,
        FOG_ESTIMATOR_CONFIG.frameWidth,
        FOG_ESTIMATOR_CONFIG.frameHeight,
      );

      void analyzeRgba(
        imageData.data,
        FOG_ESTIMATOR_CONFIG.frameWidth,
        FOG_ESTIMATOR_CONFIG.frameHeight,
      )
        .then((rawEstimate) => {
          const smoothed = smootherRef.current?.push(rawEstimate) ?? rawEstimate;
          setEstimate(smoothed);
          setFrameCount((n) => n + 1);
        })
        .finally(() => {
          inFlight = false;
        });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [active, analyzeRgba]);

  return {
    videoRef,
    active,
    error,
    estimate,
    frameCount,
    startCamera,
    stopCamera,
  };
}
