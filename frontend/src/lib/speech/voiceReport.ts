import type { FogLevel } from '@/types/domain';

export type ReportCategory = 'fog' | 'accident' | 'stopped_vehicle' | 'obstacle' | 'animal';

export interface ParsedVoiceReport {
  type: ReportCategory;
  visibility_class?: FogLevel;
  note: string;
  confirmationText: string;
}

export function parseSpokenReport(transcript: string): ParsedVoiceReport {
  const trimmed = transcript.trim();
  const lower = trimmed.toLowerCase();

  if (lower.includes('accident') || lower.includes('crash') || lower.includes('collision')) {
    return {
      type: 'accident',
      note: trimmed || 'Voice report: accident',
      confirmationText: 'Accident reported at your location.',
    };
  }
  if (
    lower.includes('stopped') ||
    lower.includes('breakdown') ||
    lower.includes('stalled') ||
    lower.includes('jam')
  ) {
    return {
      type: 'stopped_vehicle',
      note: trimmed || 'Voice report: stopped vehicle',
      confirmationText: 'Stopped vehicle reported at your location.',
    };
  }
  if (
    lower.includes('obstacle') ||
    lower.includes('debris') ||
    lower.includes('tree') ||
    lower.includes('barrier') ||
    lower.includes('rock')
  ) {
    return {
      type: 'obstacle',
      note: trimmed || 'Voice report: obstacle',
      confirmationText: 'Obstacle reported at your location.',
    };
  }
  if (
    lower.includes('animal') ||
    lower.includes('cattle') ||
    lower.includes('cow') ||
    lower.includes('dog') ||
    lower.includes('deer')
  ) {
    return {
      type: 'animal',
      note: trimmed || 'Voice report: animal on road',
      confirmationText: 'Animal reported at your location.',
    };
  }
  if (lower.includes('very dense') || lower.includes('zero')) {
    return {
      type: 'fog',
      visibility_class: 'very_dense',
      note: trimmed || 'Voice report: very dense fog',
      confirmationText: 'Very dense fog reported at your location.',
    };
  }
  if (lower.includes('moderate')) {
    return {
      type: 'fog',
      visibility_class: 'moderate',
      note: trimmed || 'Voice report: moderate fog',
      confirmationText: 'Moderate fog reported at your location.',
    };
  }
  return {
    type: 'fog',
    visibility_class: 'dense',
    note: trimmed || 'Voice report: dense fog',
    confirmationText: 'Fog reported at your location.',
  };
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: {
    0: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isVoiceRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function speakVoiceConfirmation(text: string, lang = 'en-IN', enabled = true): void {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    const voices = window.speechSynthesis.getVoices();
    const matched =
      voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (matched) {
      utterance.voice = matched;
    }
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors on restricted devices.
  }
}

export function captureVoiceTranscript(lang: string, timeoutMs = 6000): Promise<string | null> {
  const Recognition = getSpeechRecognitionCtor();
  if (!Recognition) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    const recognition = new Recognition();
    recognition.lang = lang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          recognition.stop();
        } catch {
          // ignore
        }
        resolve(null);
      }
    }, timeoutMs);

    recognition.onresult = (event) => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(event.results?.[0]?.[0]?.transcript ?? null);
      }
    };

    recognition.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    };

    recognition.onend = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    };

    try {
      recognition.start();
    } catch {
      settled = true;
      window.clearTimeout(timer);
      resolve(null);
    }
  });
}
