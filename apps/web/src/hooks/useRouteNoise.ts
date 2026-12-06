import { useQuery } from '@tanstack/react-query';
import { NOISE_BANDS } from '@bce/geo';
import { useAppStore } from '../store/useAppStore';
import { useAppConfig } from './data';
import { api } from '../services/api';
import { routeKey, type RouteClasses } from './useRouteSlope';

/** Active route split by traffic noise band (server-side lookup in the noise map). Only in the noise colour mode. */
export function useRouteNoise() {
  const { data: config } = useAppConfig();
  const lines = useAppStore((s) => s.activeRoute?.lines ?? null);
  const mode = useAppStore((s) => s.routeColorMode);
  return useQuery<RouteClasses>({
    queryKey: ['route-noise', lines ? routeKey(lines) : null],
    enabled: mode === 'noise' && !!config?.noise.available && !!lines?.length,
    staleTime: Infinity,
    gcTime: 5 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      const p = await api.noiseProfile(lines!);
      const color = Object.fromEntries(NOISE_BANDS.map((b) => [b.id, b.color]));
      return {
        coverage: 1,
        lengthByClass: p.lengthByBand,
        features: {
          type: 'FeatureCollection',
          features: p.runs.map((r) => ({
            type: 'Feature',
            properties: { classId: r.band, color: color[r.band], length: r.length },
            geometry: { type: 'LineString', coordinates: r.coordinates },
          })),
        },
      };
    },
  });
}
