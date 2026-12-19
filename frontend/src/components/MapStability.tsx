import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';

/**
 * Keeps Leaflet container dimensions synchronized across mount, responsive
 * breakpoint transitions (desktop <-> mobile), and sidebar/panel resizes.
 */
export function MapResizeObserver() {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    let rafId = window.requestAnimationFrame(() => {
      map.invalidateSize({ animate: false });
    });

    const handleResize = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        map.invalidateSize({ animate: false });
      });
    };

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(handleResize);
      observer.observe(container);
    }
    window.addEventListener('resize', handleResize);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      observer?.disconnect();
    };
  }, [map]);

  return null;
}

/**
 * Centers the map on first valid coordinate without snapping back while the
 * user pans or zooms during live data updates.
 */
export function InitialMapCenter({
  lat,
  lon,
  hasAnchor,
  respectUserInteraction = true,
}: {
  lat: number;
  lon: number;
  hasAnchor: boolean;
  respectUserInteraction?: boolean;
}) {
  const map = useMap();
  const initializedRef = useRef(false);
  const userMovedRef = useRef(false);

  useEffect(() => {
    if (!respectUserInteraction) return;
    const onUserMove = () => {
      userMovedRef.current = true;
    };
    map.on('dragstart', onUserMove);
    map.on('zoomstart', onUserMove);
    return () => {
      map.off('dragstart', onUserMove);
      map.off('zoomstart', onUserMove);
    };
  }, [map, respectUserInteraction]);

  useEffect(() => {
    if (userMovedRef.current) return;
    if (!initializedRef.current && hasAnchor) {
      initializedRef.current = true;
      map.setView([lat, lon], map.getZoom(), { animate: false });
    }
  }, [hasAnchor, lat, lon, map]);

  return null;
}
