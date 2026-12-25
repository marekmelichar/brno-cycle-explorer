import { useQuery } from '@tanstack/react-query';
import type { LngLat } from '@bce/shared';
import { api } from '../services/api';

/** Hourly forecast for a place, on a ~5 km grid, so panning around town does not refetch. */
export function useWeather(at: LngLat, enabled = true) {
  const lat = Math.round(at[1] / 0.05) * 0.05;
  const lon = Math.round(at[0] / 0.05) * 0.05;
  return useQuery({
    queryKey: ['weather', lat.toFixed(2), lon.toFixed(2)],
    queryFn: () => api.weather(lat, lon),
    enabled,
    staleTime: 10 * 60_000,
    refetchInterval: 30 * 60_000,
    retry: 1,
  });
}
