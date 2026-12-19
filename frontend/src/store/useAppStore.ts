import { create } from 'zustand';
import { getOrCreateDeviceId } from '@/lib/device/deviceId';
import type { AppMode, Report, RouteSummary, Segment, UserPosition } from '@/types/domain';

function getInitialMode(): AppMode {
  if (typeof window === 'undefined') {
    return 'live';
  }
  const params = new URLSearchParams(window.location.search);
  return params.get('demo') === '1' ? 'demo' : 'live';
}

function getInitialOnline(): boolean {
  if (typeof navigator === 'undefined') {
    return true;
  }
  return navigator.onLine;
}

export interface AppState {
  mode: AppMode;
  deviceId: string;
  currentRoute: RouteSummary | null;
  segments: Segment[];
  reports: Report[];
  userPosition: UserPosition | null;
  speedKmh: number;
  voiceEnabled: boolean;
  voiceLang: string;
  isOnline: boolean;
  crashPromptOpen: boolean;

  setMode: (mode: AppMode) => void;
  toggleMode: () => void;
  setCurrentRoute: (route: RouteSummary | null) => void;
  setSegments: (segments: Segment[]) => void;
  setReports: (reports: Report[]) => void;
  setUserPosition: (position: UserPosition | null) => void;
  setSpeedKmh: (speedKmh: number) => void;
  setVoiceEnabled: (enabled: boolean) => void;
  setVoiceLang: (lang: string) => void;
  setIsOnline: (isOnline: boolean) => void;
  setCrashPromptOpen: (open: boolean) => void;
}

export const useAppStore = create<AppState>((set) => ({
  mode: getInitialMode(),
  deviceId: getOrCreateDeviceId(),
  currentRoute: null,
  segments: [],
  reports: [],
  userPosition: null,
  speedKmh: 0,
  voiceEnabled: true,
  voiceLang: 'en-IN',
  isOnline: getInitialOnline(),
  crashPromptOpen: false,

  setMode: (mode) =>
    set((state) =>
      state.mode === mode ? {} : { mode, currentRoute: null, segments: [], reports: [] },
    ),
  toggleMode: () =>
    set((state) => ({
      mode: state.mode === 'live' ? 'demo' : 'live',
      currentRoute: null,
      segments: [],
      reports: [],
    })),
  setCurrentRoute: (currentRoute) => set({ currentRoute }),
  setSegments: (segments) => set({ segments }),
  setReports: (reports) => set({ reports }),
  setUserPosition: (userPosition) => set({ userPosition }),
  setSpeedKmh: (speedKmh) => set({ speedKmh }),
  setVoiceEnabled: (voiceEnabled) => set({ voiceEnabled }),
  setVoiceLang: (voiceLang) => set({ voiceLang }),
  setIsOnline: (isOnline) => set({ isOnline }),
  setCrashPromptOpen: (crashPromptOpen) => set({ crashPromptOpen }),
}));
