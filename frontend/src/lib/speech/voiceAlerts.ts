import type { ActiveHazard } from '@/features/drive/hazardEngine';

export type SupportedVoiceLang = 'en-IN' | 'hi-IN' | 'te-IN';
export type AnnouncementStage = '2km' | '500m';

export interface SpeechResult {
  hazardId: string;
  stage: AnnouncementStage;
  text: string;
  langUsed: string;
  interrupted: boolean;
}

export interface SpeechBackend {
  getVoices(): Array<{ lang: string; name?: string }>;
  speak(text: string, lang: string): void;
  cancel(): void;
}

const browserSpeechBackend: SpeechBackend = {
  getVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return [];
    }
    return window.speechSynthesis.getVoices();
  },
  speak(text: string, lang: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 1.0;
    const voices = window.speechSynthesis.getVoices();
    const exact = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase());
    const prefix = voices.find((v) =>
      v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()),
    );
    if (exact) {
      utterance.voice = exact;
    } else if (prefix) {
      utterance.voice = prefix;
    }
    window.speechSynthesis.speak(utterance);
  },
  cancel() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    window.speechSynthesis.cancel();
  },
};

function resolveVoiceLanguage(requestedLang: string, voices: Array<{ lang: string }>): string {
  if (voices.length === 0) {
    return requestedLang.startsWith('en') ? requestedLang : 'en-IN';
  }
  const reqLower = requestedLang.toLowerCase();
  const hasExact = voices.some((v) => v.lang.toLowerCase() === reqLower);
  const hasPrefix = voices.some((v) => v.lang.toLowerCase().startsWith(reqLower.slice(0, 2)));
  if (hasExact || hasPrefix) {
    return requestedLang;
  }
  const english = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
  return english?.lang ?? 'en-IN';
}

function distancePhraseEn(stage: AnnouncementStage): string {
  return stage === '500m' ? 'five hundred metres' : 'two kilometres';
}

function speedPhraseEn(advisory: number | null): string {
  if (advisory === null) {
    return '';
  }
  const words: Record<number, string> = {
    25: 'twenty-five',
    35: 'thirty-five',
    60: 'sixty',
    80: 'eighty',
  };
  return ` Slow to ${words[advisory] ?? String(advisory)}.`;
}

export function buildAnnouncementText(
  hazard: ActiveHazard,
  stage: AnnouncementStage,
  lang: string,
): string {
  const shortLang = lang.slice(0, 2).toLowerCase();

  if (shortLang === 'hi') {
    const dist = stage === '500m' ? '500 मीटर' : '2 किलोमीटर';
    if (hazard.kind === 'stopped_traffic') {
      return 'आगे यातायात रुका हुआ है। अभी गति कम करें।';
    }
    if (hazard.kind === 'incident') {
      return `${dist} में दुर्घटना की पुष्टि हुई है। सावधानी से चलें।`;
    }
    const speedPart = hazard.advisorySpeedKmh ? ` गति ${hazard.advisorySpeedKmh} रखें।` : '';
    if (hazard.fogLevel === 'very_dense') {
      return `${dist} में बहुत घना कोहरा है।${speedPart}`;
    }
    if (hazard.fogLevel === 'dense') {
      return `${dist} में घना कोहरा है।${speedPart}`;
    }
    if (hazard.fogLevel === 'moderate') {
      return `${dist} में मध्यम कोहरा है।${speedPart}`;
    }
    return `${dist} में हल्की धुंध है।`;
  }

  if (shortLang === 'te') {
    const dist = stage === '500m' ? '500 మీటర్లలో' : '2 కిలోమీటర్లలో';
    if (hazard.kind === 'stopped_traffic') {
      return 'ముందు ట్రాఫిక్ నిలిచిపోయింది. వెంటనే వేగం తగ్గించండి.';
    }
    if (hazard.kind === 'incident') {
      return `${dist} ప్రమాదం నిర్ధారించబడింది. జాగ్రత్తగా డ్రైవ్ చేయండి.`;
    }
    const speedPart = hazard.advisorySpeedKmh ? ` వేగం ${hazard.advisorySpeedKmh} కు తగ్గించండి.` : '';
    if (hazard.fogLevel === 'very_dense') {
      return `${dist} చాలా దట్టమైన పొగమంచు ఉంది.${speedPart}`;
    }
    if (hazard.fogLevel === 'dense') {
      return `${dist} దట్టమైన పొగమంచు ఉంది.${speedPart}`;
    }
    if (hazard.fogLevel === 'moderate') {
      return `${dist} మధ్యస్థ పొగమంచు ఉంది.${speedPart}`;
    }
    return `${dist} తేలికపాటి పొగమంచు ఉంది.`;
  }

  const distEn = distancePhraseEn(stage);
  if (hazard.kind === 'stopped_traffic') {
    return 'Traffic stopped ahead. Slow down now.';
  }
  if (hazard.kind === 'incident') {
    return `Confirmed ${hazard.incidentType ?? 'incident'} in ${distEn}.`;
  }
  if (hazard.fogLevel === 'very_dense') {
    return `Very dense fog in ${distEn}.${speedPhraseEn(hazard.advisorySpeedKmh)}`;
  }
  if (hazard.fogLevel === 'dense') {
    return `Dense fog in ${distEn}.${speedPhraseEn(hazard.advisorySpeedKmh)}`;
  }
  if (hazard.fogLevel === 'moderate') {
    return `Moderate fog in ${distEn}.${speedPhraseEn(hazard.advisorySpeedKmh)}`;
  }
  return `Mist in ${distEn}.`;
}

const COOLDOWN_MS = 60_000;

export class VoiceAlertController {
  private readonly backend: SpeechBackend;
  private readonly lastSpokenAt = new Map<string, number>();
  private readonly spokenStages = new Map<string, Set<AnnouncementStage>>();

  constructor(backend: SpeechBackend = browserSpeechBackend) {
    this.backend = backend;
  }

  public reset(): void {
    this.lastSpokenAt.clear();
    this.spokenStages.clear();
    this.backend.cancel();
  }

  public cancel(): void {
    this.backend.cancel();
  }

  public maybeAnnounce(
    hazard: ActiveHazard | null,
    options: { enabled: boolean; lang: string; nowMs?: number },
  ): SpeechResult | null {
    if (!options.enabled || !hazard || hazard.isCurrentZone) {
      return null;
    }

    let stage: AnnouncementStage | null = null;
    if (hazard.distanceAheadKm <= 0.55) {
      stage = '500m';
    } else if (hazard.distanceAheadKm <= 2.05) {
      stage = '2km';
    }

    if (!stage) {
      return null;
    }

    const nowMs = options.nowMs ?? Date.now();
    const lastTime = this.lastSpokenAt.get(hazard.id);
    if (lastTime !== undefined && nowMs - lastTime < COOLDOWN_MS) {
      return null;
    }

    const stages = this.spokenStages.get(hazard.id) ?? new Set<AnnouncementStage>();
    if (stages.has(stage)) {
      return null;
    }

    stages.add(stage);
    this.spokenStages.set(hazard.id, stages);
    this.lastSpokenAt.set(hazard.id, nowMs);

    const voices = this.backend.getVoices();
    const langUsed = resolveVoiceLanguage(options.lang, voices);
    const text = buildAnnouncementText(hazard, stage, langUsed);

    const interrupted = hazard.kind === 'stopped_traffic';
    if (interrupted) {
      this.backend.cancel();
    }
    this.backend.speak(text, langUsed);

    return {
      hazardId: hazard.id,
      stage,
      text,
      langUsed,
      interrupted,
    };
  }
}
