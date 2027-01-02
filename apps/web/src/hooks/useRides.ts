import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { elevationStats, samplePoints, simplifyLine, smoothElevations, trackLines, type Track } from '@bce/geo';
import type { LngLat, TerrainConfig } from '@bce/shared';
import { createElevationSampler } from '../services/dem';
import { queryClient } from '../services/queryClient';
import { makeCover } from '../services/ridePhoto';
import type { FullRide, RideLog } from '@bce/ride';
import { rideDb } from '../services/rideDb';
import { rescueRides } from '../services/rideLog';
import { useAppStore } from '../store/useAppStore';
import { useAppConfig } from './data';

const LIST = ['rides'];
const one = (id: string | null) => ['ride', id];
const cover = (id: string) => ['ride-photo', id];

/** The diary, the latest ride first. */
export function useRides() {
  return useQuery({
    queryKey: LIST,
    retry: false,
    queryFn: async () => {
      await rescueRides();
      return (await rideDb.list()).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    },
  });
}

/** The ride opened from the diary. */
export function useOpenRide() {
  const id = useAppStore((s) => (s.tab === 'rides' ? s.rideOpen : null));
  return useQuery({ queryKey: one(id), enabled: id !== null, staleTime: Infinity, retry: false, queryFn: () => rideDb.get(id!) });
}

/** Fine enough for a street, and a small part of the recorded points. */
const MAP_TOLERANCE_M = 4;
export interface RideLines {
  id: string;
  name: string;
  startedAt: string;
  distance: number;
  lines: LngLat[][];
}

/** The ways of all rides, the latest one last (on top); read only while the list of rides is open. */
export function useAllRideLines(): RideLines[] | null {
  const on = useAppStore((s) => s.tab === 'rides' && s.rideOpen === null);
  const { data: rides } = useRides();
  const { data } = useQuery({
    queryKey: ['ride-lines', rides?.map((r) => r.id).join()],
    enabled: on && !!rides?.length,
    staleTime: Infinity,
    retry: false,
    structuralSharing: false, // thousands of points; comparing them is not worth it
    queryFn: async () => {
      const tracks = await rideDb.tracks();
      return new Map([...tracks].map(([id, track]) => [id, trackLines(track).map((l) => simplifyLine(l, MAP_TOLERANCE_M))]));
    },
  });
  return useMemo(
    () => (on && data && rides ? [...rides].reverse().map(({ id, name, startedAt, distance }) => ({ id, name, startedAt, distance, lines: data.get(id) ?? [] })) : null),
    [on, data, rides],
  );
}

/** Shown at once, even before (or without) being stored. */
export function showRide(ride: FullRide) {
  queryClient.setQueryData(one(ride.id), ride);
}
export const refreshRides = () => queryClient.invalidateQueries({ queryKey: LIST });

export async function changeRide(id: string, part: Partial<Pick<RideLog, 'name' | 'gain'>>) {
  await rideDb.change(id, part);
  queryClient.setQueryData<FullRide | null>(one(id), (r) => r && { ...r, ...part });
  await refreshRides();
}
export async function removeRide(id: string) {
  await rideDb.remove(id);
  useAppStore.getState().set({ rideOpen: null });
  queryClient.removeQueries({ queryKey: one(id) });
  queryClient.removeQueries({ queryKey: cover(id) });
  await refreshRides();
}

/** Address of the cover photo for <img>; null while it is read or when there is none. */
export function useRidePhoto(ride: RideLog): string | null {
  const { data } = useQuery({ queryKey: cover(ride.id), enabled: !!ride.thumb, staleTime: Infinity, retry: false, queryFn: async () => (await rideDb.photo(ride.id)) ?? null });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!data || !ride.thumb) return setUrl(null);
    const next = URL.createObjectURL(new Blob([data.bytes], { type: data.type }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [data, ride.thumb]);
  return url;
}

/** Sets the cover photo of a ride, or takes it away. */
export async function changeRidePhoto(id: string, file: Blob | null) {
  const made = file && (await makeCover(file));
  const thumb = made?.thumb ?? null;
  await rideDb.setPhoto(id, made?.photo ?? null, thumb);
  queryClient.setQueryData(cover(id), made?.photo ?? null);
  queryClient.setQueryData<FullRide | null>(one(id), (r) => r && { ...r, thumb });
  await refreshRides();
}

/** Climbing by the terrain model, the same as of a sketched route: heights from the GPS of a phone are off by tens of metres. */
async function trackGain(terrain: TerrainConfig, track: Track): Promise<number | null> {
  const points = samplePoints(trackLines(track), 25);
  if (points.length < 2) return null;
  const { elevationAt } = await createElevationSampler(terrain, [points.map((x) => x.p)]);
  const high = points.map((x) => ({ ...x, e: elevationAt(x.p) }));
  if (high.filter((x) => x.e !== null).length < high.length * 0.9) return null;
  return elevationStats(smoothElevations(high).map((x) => x.e))?.gain ?? null;
}

/** Fills in the climbing of the opened ride, now or on another visit when there is a signal. */
export function useRideGain(ride: FullRide) {
  const terrain = useAppConfig().data?.terrain ?? null;
  const { data } = useQuery({
    queryKey: ['ride-gain', ride.id],
    enabled: ride.gain === null && !!terrain,
    retry: 1,
    queryFn: () => trackGain(terrain!, ride.track),
  });
  useEffect(() => {
    if (ride.gain === null && data != null) changeRide(ride.id, { gain: data }).catch(() => undefined);
  }, [ride.id, ride.gain, data]);
  return ride.gain ?? data ?? null;
}
