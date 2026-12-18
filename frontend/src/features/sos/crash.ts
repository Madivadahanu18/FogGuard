export const CRASH_ACCEL_THRESHOLD_MPS2 = 35;
export const CRASH_STOP_SPEED_KMH = 5;
export const CRASH_WINDOW_MS = 10_000;

export interface AccelSample {
  x: number | null;
  y: number | null;
  z: number | null;
}

export function computeAccelerationMagnitude(sample: AccelSample): number {
  const x = sample.x ?? 0;
  const y = sample.y ?? 0;
  const z = sample.z ?? 0;
  return Math.sqrt(x * x + y * y + z * z);
}

export class CrashDetector {
  private impactAtMs: number | null = null;
  private triggered = false;

  public reset(): void {
    this.impactAtMs = null;
    this.triggered = false;
  }

  public evaluateSample(input: { accel: AccelSample; speedKmh: number; nowMs?: number }): boolean {
    const nowMs = input.nowMs ?? Date.now();
    if (this.triggered) {
      return false;
    }

    const magnitude = computeAccelerationMagnitude(input.accel);
    if (magnitude > CRASH_ACCEL_THRESHOLD_MPS2 && this.impactAtMs === null) {
      this.impactAtMs = nowMs;
    }

    if (this.impactAtMs !== null) {
      if (nowMs - this.impactAtMs > CRASH_WINDOW_MS) {
        this.impactAtMs = magnitude > CRASH_ACCEL_THRESHOLD_MPS2 ? nowMs : null;
      } else if (input.speedKmh < CRASH_STOP_SPEED_KMH) {
        this.triggered = true;
        return true;
      }
    }

    return false;
  }
}

export type MotionPermissionState = 'unknown' | 'granted' | 'denied' | 'unsupported';

interface DeviceMotionEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export function needsExplicitMotionPermission(): boolean {
  if (typeof window === 'undefined') return false;
  const dm = (window as unknown as { DeviceMotionEvent?: DeviceMotionEventWithPermission })
    .DeviceMotionEvent;
  return typeof dm?.requestPermission === 'function';
}

export async function requestMotionPermission(): Promise<MotionPermissionState> {
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
    return 'unsupported';
  }
  const dm = (window as unknown as { DeviceMotionEvent?: DeviceMotionEventWithPermission })
    .DeviceMotionEvent;
  if (typeof dm?.requestPermission === 'function') {
    try {
      const result = await dm.requestPermission();
      return result === 'granted' ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }
  return 'granted';
}
