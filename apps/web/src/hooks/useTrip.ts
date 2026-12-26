import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { elevationStats, gradeAt, indexAt, keyClimb, lineLength, pickStops, samplePoints, smoothElevations, steepRuns, withRouteElevations, type KeyClimb, type RidePoint, type RideStop, type SteepRun } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { createElevationSampler } from '../services/dem';
import { rideTime } from '../services/places';
import { loadTripTiles, runsFromOsm, surfaceAt, type SurfaceRun, type TripPlaceType } from '../services/tripTiles';
import { useAppStore, type ActiveRoute } from '../store/useAppStore';
import { useAppConfig } from './data';
import { routeKey } from './useRouteSlope';

/** The route screen is on (it needs a route: clearing the route closes it). */
export const useTripOpen = () => useAppStore((s) => s.tripOpen && !!s.activeRoute);

export interface Trip {
  route: ActiveRoute;
  points: RidePoint[];
  distance: number;
  duration: number;
  /** null while loading or unknown. */
  gain: number | null;
  hasHeights: boolean;
  climb: KeyClimb | null;
  /** All climbs of 6 % and more. */
  steep: SteepRun[];
  top: RidePoint | null;
  stops: Array<RideStop<TripPlaceType>>;
  refs: string[];
  surface: SurfaceRun[];
  /** Stops are being read / cannot be read. */
  loadingStops: boolean;
  stopsFailed: boolean;
}

const NO_ROUTE: LngLat[][] = [];

/** Everything the route screen shows; shared by the panel, the profile and the map (computed once, cached). */
export function useTrip(): Trip | null {
  const open = useTripOpen();
  const route = useAppStore((s) => s.activeRoute);
  const { data: config } = useAppConfig();
  const terrain = config?.terrain ?? null;
  const cycle = config?.cycle.available && config.cycle.ready ? config.cycle : null;
  const lines = open && route ? route.lines : NO_ROUTE;
  const key = useMemo(() => routeKey(lines), [lines]);
  const flat = useMemo(() => samplePoints(lines, 25), [lines]);
  const own = useMemo(() => withRouteElevations(flat, lines, route?.elevations ?? null), [flat, lines, route?.elevations]);

  // a route without its own heights (sketch, some GPX files): the tiles the relief is drawn from
  const dem = useQuery({
    queryKey: ['trip-heights', terrain?.url, key],
    enabled: open && !own && !!terrain && flat.length > 1,
    staleTime: Infinity,
    retry: 1,
    queryFn: async () => {
      const sampler = await createElevationSampler(terrain!, [flat.map((x) => x.p)]);
      const points = flat.map((x) => ({ ...x, e: sampler.elevationAt(x.p) }));
      return points.filter((x) => x.e !== null).length >= points.length * 0.9 ? points : null;
    },
  });
  const tiles = useQuery({
    queryKey: ['trip-tiles', cycle?.dataDate, key],
    enabled: open && !!cycle && flat.length > 1,
    staleTime: Infinity,
    retry: 1,
    queryFn: () => loadTripTiles(flat, cycle!.maxzoom),
  });

  return useMemo(() => {
    if (!open || !route || flat.length < 2) return null;
    const raw = own ?? dem.data ?? null;
    const points = raw ? smoothElevations(raw) : flat;
    const distance = route.engineDistance ?? route.lines.reduce((a, l) => a + lineLength(l), 0);
    // the router's heights give the same climb as the planner shows
    const gain = raw ? elevationStats(own && route.elevations ? route.elevations : points.map((x) => x.e))?.gain ?? null : null;
    const total = points[points.length - 1].d;
    const heights = points.filter((x) => x.e !== null);
    const top = heights.length ? heights.reduce((a, b) => (b.e! > a.e! ? b : a)) : null;
    const low = heights.length ? Math.min(...heights.map((x) => x.e!)) : 0;
    return {
      route,
      points,
      distance,
      duration: rideTime(distance),
      gain,
      hasHeights: !!raw,
      climb: keyClimb(points),
      steep: steepRuns(points),
      // worth a line only on a hilly ride and away from its ends
      top: top && top.e! - low >= 40 && top.d > 300 && total - top.d > 300 ? top : null,
      stops: tiles.data ? pickStops(points, tiles.data.places) : [],
      refs: tiles.data?.refs ?? [],
      surface: route.osm?.length ? runsFromOsm(route.osm, total, route.engineDistance) : tiles.data?.surface ?? [],
      loadingStops: tiles.isLoading,
      stopsFailed: tiles.isError || (!!config && !cycle),
    };
  }, [open, route, flat, own, dem.data, tiles.data, tiles.isLoading, tiles.isError, config, cycle]);
}

export interface TripPlaceInfo {
  index: number;
  point: RidePoint;
  grade: number | null;
  surface: SurfaceRun | null;
}
/** The place on the ride chosen in the profile, the list or the map. */
export function tripPlaceAt(trip: Trip, d: number): TripPlaceInfo {
  const index = indexAt(trip.points, d);
  const point = trip.points[index];
  return { index, point, grade: gradeAt(trip.points, index), surface: surfaceAt(trip.surface, point.d) };
}
