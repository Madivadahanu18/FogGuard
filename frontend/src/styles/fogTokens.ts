import type { FogLevel } from '@/types/domain';

export interface FogLevelToken {
  level: FogLevel;
  color: string;
  label: string;
  dashArray?: string;
  patternLabel: string;
  visibilityRange: string;
  badgeClassName: string;
}

export const FOG_LEVEL_ORDER: FogLevel[] = [
  'very_dense',
  'dense',
  'moderate',
  'mist',
  'none_reported',
  'no_data',
];

export const FOG_LEVEL_TOKENS: Record<FogLevel, FogLevelToken> = {
  very_dense: {
    level: 'very_dense',
    color: '#7F1D1D',
    label: 'Very dense fog',
    dashArray: undefined,
    patternLabel: 'Solid line',
    visibilityRange: '< 50 m',
    badgeClassName: 'border-red-500 bg-[#7F1D1D] text-white',
  },
  dense: {
    level: 'dense',
    color: '#DC2626',
    label: 'Dense fog',
    dashArray: undefined,
    patternLabel: 'Solid line',
    visibilityRange: '50–199 m',
    badgeClassName: 'border-red-300 bg-[#DC2626] text-white',
  },
  moderate: {
    level: 'moderate',
    color: '#F97316',
    label: 'Moderate fog',
    dashArray: '8 4',
    patternLabel: 'Long dash (8 4)',
    visibilityRange: '200–499 m',
    badgeClassName: 'border-orange-200 bg-[#F97316] text-slate-950',
  },
  mist: {
    level: 'mist',
    color: '#EAB308',
    label: 'Mist',
    dashArray: '2 6',
    patternLabel: 'Dotted (2 6)',
    visibilityRange: '500–999 m',
    badgeClassName: 'border-yellow-200 bg-[#EAB308] text-slate-950',
  },
  none_reported: {
    level: 'none_reported',
    color: '#16A34A',
    label: 'No fog reported',
    dashArray: undefined,
    patternLabel: 'Solid line',
    visibilityRange: '≥ 1000 m',
    badgeClassName: 'border-emerald-200 bg-[#16A34A] text-slate-950',
  },
  no_data: {
    level: 'no_data',
    color: '#9CA3AF',
    label: 'No data',
    dashArray: '1 8',
    patternLabel: 'Sparse dots (1 8)',
    visibilityRange: 'Unknown',
    badgeClassName: 'border-slate-300 bg-[#9CA3AF] text-slate-950',
  },
};

export function getFogLevelToken(level: FogLevel): FogLevelToken {
  return FOG_LEVEL_TOKENS[level];
}
