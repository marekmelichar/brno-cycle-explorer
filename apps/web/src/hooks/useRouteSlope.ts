import { useQuery } from '@tanstack/react-query';
import { SLOPE_CLASSES, slopeRuns } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { useAppStore } from '../store/useAppStore';
import { useAppConfig } from './data';
import { createElevationSampler } from '../services/dem';

/** A route split into coloured runs, with metres per class (slope or noise mode). */
export interface RouteClasses {
  features: GeoJSON.FeatureCollection;
  /** Metres of route per class id. */
  lengthByClass: Record<string, number>;
  /** Share of the source data that loaded (elevation tiles); < 1 means gaps were filled in. */
  coverage: number;
}

/** Cheap identity for a route geometry (the lines array is replaced on every change anyway). */
export function routeKey(lines: LngLat[][]): string {
  const n = lines.reduce((a, l) => a + l.length, 0);
  const pts = lines.flatMap((l) => [l[0], l[Math.floor(l.length / 2)], l[l.length - 1]]).filter(Boolean);
  return `${lines.length}:${n}:${pts.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(';')}`;
}

export type RouteSlope = RouteClasses;

/** Gradient-coloured runs of the active route; only computed while the "slope" colour mode is on. */
export function useRouteSlope() {
  const { data: config } = useAppConfig();
  const terrain = config?.terrain ?? null;
  const lines = useAppStore((s) => s.activeRoute?.lines ?? null);
  const mode = useAppStore((s) => s.routeColorMode);
  return useQuery<RouteClasses>({
    queryKey: ['route-slope', terrain?.url, lines ? routeKey(lines) : null],
    enabled: mode === 'slope' && !!terrain && !!lines?.length,
    staleTime: Infinity,
    gcTime: 5 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      const sampler = await createElevationSampler(terrain!, lines!);
      const runs = slopeRuns(lines!, sampler.elevationAt);
      if (!runs.length) throw new Error('no elevation data');
      const lengthByClass = Object.fromEntries(SLOPE_CLASSES.map((c) => [c.id, 0]));
      for (const r of runs) lengthByClass[r.classId] += r.length;
      return {
        coverage: sampler.coverage,
        lengthByClass,
        features: {
          type: 'FeatureCollection',
          features: runs.map((r) => ({
            type: 'Feature',
            properties: { classId: r.classId, color: r.color, grade: Math.round(r.grade * 10) / 10, length: Math.round(r.length) },
            geometry: { type: 'LineString', coordinates: r.coordinates },
          })),
        },
      };
    },
  });
}
