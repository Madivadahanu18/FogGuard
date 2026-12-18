import clsx from 'clsx';
import { BadgeCheck } from 'lucide-react';
import { DataAge } from '@/components/DataAge';
import type { DriveContext } from '@/features/drive/hazardEngine';
import { FOG_LEVEL_TOKENS } from '@/styles/fogTokens';

interface DriveAlertBannerProps {
  context: DriveContext;
}

function formatDistanceAhead(km: number): string {
  if (km < 1) {
    const meters = Math.max(50, Math.round((km * 1000) / 50) * 50);
    return `${meters} m`;
  }
  return `${km.toFixed(1)} km`;
}

export function DriveAlertBanner({ context }: DriveAlertBannerProps) {
  const {
    primaryHazard,
    currentSegment,
    effectiveAdvisorySpeedKmh,
    nearestOffRoadStop,
    nearestTraumaCare,
    dataUpdatedAt,
    dataConfidence,
    stale,
  } = context;

  const isStoppedTraffic = primaryHazard?.kind === 'stopped_traffic';
  const isVeryDense =
    primaryHazard?.fogLevel === 'very_dense' || primaryHazard?.kind === 'incident';
  const isDense = primaryHazard?.fogLevel === 'dense';
  const isModerate = primaryHazard?.fogLevel === 'moderate';
  const isMist = primaryHazard?.fogLevel === 'mist';

  const hasSafetyAlert = isStoppedTraffic || isVeryDense || isDense || isModerate || isMist;

  const containerStyle = isStoppedTraffic
    ? 'border-red-200 bg-red-700 text-white'
    : isVeryDense
      ? 'border-red-400 bg-[#7F1D1D] text-white'
      : isDense
        ? 'border-red-300 bg-[#991B1B] text-white'
        : isModerate
          ? 'border-orange-300 bg-orange-950/90 text-orange-50'
          : isMist
            ? 'border-yellow-300 bg-yellow-950/90 text-yellow-50'
            : 'border-concrete bg-concrete text-burnt';

  let headline = 'No fog reported';
  if (isStoppedTraffic && primaryHazard) {
    headline = `⚠️ TRAFFIC STOPPED ${formatDistanceAhead(primaryHazard.distanceAheadKm)} AHEAD — SLOW DOWN NOW`;
  } else if (primaryHazard) {
    const icon = primaryHazard.kind === 'incident' ? '🚧' : '🌫️';
    headline = primaryHazard.isCurrentZone
      ? `${icon} ${primaryHazard.title} NOW`
      : `${icon} ${primaryHazard.title} IN ${formatDistanceAhead(primaryHazard.distanceAheadKm)}`;
  } else if (currentSegment?.level === 'no_data') {
    headline = FOG_LEVEL_TOKENS.no_data.label;
  }

  const visibilityM = primaryHazard?.visibilityM ?? currentSegment?.visibility_m ?? null;
  const visibilityText =
    visibilityM !== null ? `Visibility ~${visibilityM} m` : 'Visibility unmeasured';

  return (
    <section
      role="status"
      aria-live="assertive"
      data-testid="drive-alert-banner"
      className={clsx('w-full rounded-2xl border-2 p-4 shadow-2xl sm:p-6', containerStyle)}
    >
      <h1 className="text-2xl font-black leading-tight tracking-tight sm:text-3xl">{headline}</h1>

      <div
        className={clsx(
          'mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium sm:text-base',
          hasSafetyAlert ? 'text-white/95' : 'text-burnt',
        )}
      >
        <span>{visibilityText}</span>
        <span aria-hidden="true">·</span>
        <DataAge
          fetchedAt={primaryHazard?.updatedAt ?? dataUpdatedAt}
          confidence={primaryHazard?.confidence ?? dataConfidence}
          stale={stale}
          className={clsx('text-sm', hasSafetyAlert ? 'text-white/95' : 'text-burnt')}
        />
      </div>

      <p
        className={clsx(
          'mt-2 text-base font-bold sm:text-lg',
          hasSafetyAlert ? 'text-white' : 'text-burnt',
        )}
      >
        {effectiveAdvisorySpeedKmh !== null
          ? `Advisory ${effectiveAdvisorySpeedKmh} km/h · keep a 4-second gap`
          : 'Advisory: follow posted highway speed limit'}
      </p>

      <div
        className={clsx(
          'mt-3 flex flex-col gap-1.5 border-t pt-3 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5',
          hasSafetyAlert ? 'border-white/20' : 'border-burnt/20',
        )}
      >
        {nearestOffRoadStop ? (
          <div className="flex flex-wrap items-center gap-2 font-semibold">
            <span>
              🅿️ Off-road stop: {nearestOffRoadStop.poi.name},{' '}
              {formatDistanceAhead(nearestOffRoadStop.distanceAheadKm)},{' '}
              {nearestOffRoadStop.side === 'ON_ROUTE' ? 'AHEAD' : nearestOffRoadStop.side}
            </span>
            {nearestOffRoadStop.poi.verified === true ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Verified
              </span>
            ) : null}
          </div>
        ) : (
          <div className={hasSafetyAlert ? 'text-white/80' : 'text-burnt/85'}>
            🅿️ Off-road stop: scanning corridor ahead
          </div>
        )}

        {nearestTraumaCare ? (
          <div className="font-semibold">
            🏥 Trauma care {nearestTraumaCare.distanceKm} km · 📞 {nearestTraumaCare.emergencyPhone}
          </div>
        ) : null}
      </div>
    </section>
  );
}
