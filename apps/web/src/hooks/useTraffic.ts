import { useQuery } from '@tanstack/react-query';
import { useAppStore } from '../store/useAppStore';
import { useAppConfig } from './data';
import { api } from '../services/api';

/** Matches the server's refresh interval: polling faster would only return the same data. */
export const TRAFFIC_POLL_MS = 120_000;

/**
 * Live traffic, only while the layer is on or the planner shows route variants (they are checked
 * for closures and accidents). React Query pauses the interval while the tab is hidden
 * (refetchIntervalInBackground: false), so a phone in a pocket makes no requests.
 */
export function useTraffic() {
  const { data: config } = useAppConfig();
  const on = useAppStore((s) => s.showTraffic || s.candidates.length > 0);
  return useQuery({
    queryKey: ['traffic'],
    queryFn: api.traffic,
    enabled: on && !!config?.traffic.available,
    refetchInterval: TRAFFIC_POLL_MS,
    refetchIntervalInBackground: false,
    staleTime: 60_000,
    retry: 1,
  });
}
