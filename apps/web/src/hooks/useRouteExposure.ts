import { useMemo } from 'react';
import { EXPOSURE_CLASSES, exposureRuns } from '@bce/geo';
import { osmScale } from '../services/osm';
import { routeColorModeOf, useAppStore } from '../store/useAppStore';
import { useActiveAnalysis } from './data';

const COLOR = Object.fromEntries(EXPOSURE_CLASSES.map((c) => [c.id, c.color]));

/** The planned route cut by how much it has to do with cars; null in the other colour modes. */
export function useRouteExposure(): GeoJSON.FeatureCollection | null {
  const active = useAppStore((s) => s.activeRoute);
  const on = useAppStore((s) => routeColorModeOf(s) === 'cars');
  const analysis = useActiveAnalysis();
  return useMemo(() => {
    if (!on || !active || !analysis) return null;
    return {
      type: 'FeatureCollection',
      features: exposureRuns(analysis.sections, active.osm, osmScale(active, analysis))
        .filter((r) => r.coordinates.length > 1)
        .map((r) => ({
          type: 'Feature',
          properties: { classId: r.cls, color: COLOR[r.cls], length: r.length, sectionId: r.sectionId },
          geometry: { type: 'LineString', coordinates: r.coordinates },
        })),
    };
  }, [on, active, analysis]);
}
