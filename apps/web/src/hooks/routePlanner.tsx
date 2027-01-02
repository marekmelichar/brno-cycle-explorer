import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { pavedTransfer, analyzeRoute, elevationStats, haversine, scoreRoute } from '@bce/geo';
import type { LngLat, RouteCandidate, RouteRequest, RouteResponse } from '@bce/shared';
import { api, ApiError, apiErrorText } from '../services/api';
import { loopsArea, routeOfCandidate } from '../services/variant';
import { linesBounds } from '../services/geometry';
import { mapCenter } from '../services/mapHandle';
import { ARRIVED_M, loopStart } from '../services/places';
import { nameWaypoint } from '../services/waypointNames';
import { isLoopPlan, newWaypointId, useAppStore, type ActiveRoute, type Waypoint } from '../store/useAppStore';
import { useNotify } from '../components/Notifier';
import { useI18n } from '../i18n';
import { useAppConfig, useInfraIndex } from './data';

interface NamedPoint {
  name: string;
  position: LngLat;
}

interface RoutePlanner {
  /** Calculates the route through the points; fit zooms the map to the result. */
  calculate: (wps?: Waypoint[], fit?: boolean) => void;
  calculating: boolean;
  selectCandidate: (c: RouteCandidate) => void;
  /** Route to a destination from the given start, or else from where I am (or from home), shown on the route screen of the planner. */
  goTo: (dest: NamedPoint, from?: NamedPoint) => void;
  /** A loop of about so many kilometres from where I am (or from home). */
  goLoop: (km: number) => void;
  /** Length of the loop whose start is being located right now. */
  locatingLoop: number | null;
  /** Destination whose start is being located right now. */
  locatingTo: LngLat | null;
}

const Ctx = createContext<RoutePlanner | null>(null);

export function useRoutePlanner(): RoutePlanner {
  const v = useContext(Ctx);
  if (!v) throw new Error('RoutePlannerProvider is missing');
  return v;
}

const samePoints = (a: Waypoint[], b: Waypoint[]) =>
  a.length === b.length && a.every((w, i) => w.position[0] === b[i].position[0] && w.position[1] === b[i].position[1]);

/** Device location, or null when it is refused, unknown or too slow. */
export function currentPosition(): Promise<LngLat | null> {
  if (!('geolocation' in navigator)) return Promise.resolve(null);
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve([Number(p.coords.longitude.toFixed(6)), Number(p.coords.latitude.toFixed(6))]),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    ),
  );
}

/**
 * Route calculation shared by the home screen, the map and the planner. It lives above the panels,
 * so switching a panel does not drop a running calculation.
 */
export function RoutePlannerProvider({ children }: { children: ReactNode }) {
  const notify = useNotify();
  const { t } = useI18n();
  const { data: config } = useAppConfig();
  const index = useInfraIndex();
  const routingAvailable = !!config?.routing.available;
  const engineId = useAppStore((s) => s.engine);
  const engine = config?.routing.engines.some((e) => e.id === engineId) ? engineId : config?.routing.defaultEngine ?? null;
  const tab = useAppStore((s) => s.tab);
  const waypoints = useAppStore((s) => s.waypoints);
  const roundTrip = useAppStore((s) => s.roundTrip);
  const rideType = useAppStore((s) => s.rideType);
  const preference = useAppStore((s) => s.preference);
  const plannerMode = useAppStore((s) => s.plannerMode);
  const routeDirty = useAppStore((s) => s.routeDirty);
  const gpxShown = useAppStore((s) => s.activeRoute?.kind === 'gpx');
  const { mutate, isPending } = useMutation({
    mutationFn: (v: { req: RouteRequest; loops: { onCandidate: (c: RouteCandidate) => void; abort: AbortController } | null }): Promise<RouteResponse & { complete?: boolean }> =>
      v.loops ? api.loops(v.req, v.loops.onCandidate, v.loops.abort) : api.route(v.req),
  });
  /** The calculation of loops that is running, to stop it when another one starts. */
  const running = useRef<AbortController | null>(null);
  /** The loop shown on its own accord while the others are being calculated. */
  const firstLoop = useRef<ActiveRoute | null>(null);
  const [locatingTo, setLocatingTo] = useState<LngLat | null>(null);
  const [locatingLoop, setLocatingLoop] = useState<number | null>(null);
  const goToSeq = useRef(0);
  const interrupted = useRef(false);

  const selectCandidate = (c: RouteCandidate) => {
    useAppStore.getState().set({
      selectedCandidateId: c.id,
      activeRoute: routeOfCandidate(c, t),
      selectedSectionId: null,
      analysisOpen: false, // planner: map first, section table on demand
    });
  };

  /** One loop of several: show it at once, and leave the choice to the user from then on. */
  const handleLoop = (c: RouteCandidate, wps: Waypoint[], fit: boolean, abort: AbortController) => {
    const st = useAppStore.getState();
    if (abort.signal.aborted) return;
    if (!samePoints(st.waypoints, wps)) {
      abort.abort(); // cleared or changed meanwhile
      return;
    }
    if (st.tab === 'gpx' && st.activeRoute?.kind === 'gpx') return;
    const first = st.loops !== 'coming';
    st.set({ candidates: first ? [c] : [...st.candidates, c], loops: 'coming' });
    const wanted = st.wantedVariant?.startId === wps[0].id && st.wantedVariant.id === c.id;
    if (first || (wanted && !tookOver())) {
      selectCandidate(c);
      firstLoop.current = useAppStore.getState().activeRoute;
    }
    // room for all directions at once, so the map does not move with every loop
    if (first && (fit || st.fitResult)) st.fitTo(loopsArea(wps[0].position, c.targetDistance ?? c.distance));
  };

  /** The user chose a loop, opened it or set off before the others were ready. */
  const tookOver = () => {
    const st = useAppStore.getState();
    return st.loops === 'coming' && (st.activeRoute !== firstLoop.current || st.tripOpen || !!st.ride);
  };

  const handleResult = (res: RouteResponse & { complete?: boolean }, wps: Waypoint[], fit: boolean) => {
    const st = useAppStore.getState();
    const keep = tookOver();
    st.set({ loops: keep ? 'kept' : st.loops && 'done' });
    // cleared or changed meanwhile (a change triggers its own calculation)
    if (!samePoints(st.waypoints, wps)) return;
    if (st.tab === 'gpx' && st.activeRoute?.kind === 'gpx') {
      st.set({ routeDirty: true }); // a GPX file was opened meanwhile: keep it, calculate again in the planner
      return;
    }
    if (!res.candidates.length) {
      notify(t('planner.noRoute'), 'warning');
      return;
    }
    const wanted = st.wantedVariant?.startId === wps[0].id ? st.wantedVariant.id : null;
    const showAll = fit || st.fitResult;
    st.set({ candidates: res.candidates, wantedVariant: null, fitResult: false });
    if (res.complete === false) notify(t('planner.loopsCut'), 'warning');
    // the places come first, the length second: say so when they do not fit in it
    if (wps.length > 1 && res.candidates.every((c) => c.targetDistance && c.distance > c.targetDistance * 1.1)) notify(t('planner.viaLong'), 'info');
    if (res.warnings.length) notify(res.warnings.join(' '), 'warning');
    if (keep) return;
    // pick best-scored candidate
    const minDist = Math.min(...res.candidates.map((c) => c.distance));
    const best = [...res.candidates]
      .map((c) => {
        const a = index ? analyzeRoute([c.coordinates], index, st.matchOptions) : null;
        const g = c.elevation ? elevationStats(c.elevation)?.gain ?? null : null;
        return { c, sc: a ? scoreRoute(a, st.preference, { elevationGain: g, shortestDistance: minDist }).score : 0 };
      })
      .sort((a, b) => b.sc - a.sc)[0].c;
    const linked = wanted ? res.candidates.find((c) => c.id === wanted) : undefined;
    if (wanted && !linked) notify(t('planner.sharedOther'), 'info');
    const shown = linked ?? best;
    selectCandidate(shown);
    if (showAll) {
      const b = linesBounds(res.candidates.map((c) => c.coordinates));
      if (b) st.fitTo(b);
    }
  };

  /** fit: zoom to the result (explicit calculations); automatic recalculations keep the view. */
  const calculate = (wps = useAppStore.getState().waypoints, fit = true) => {
    const s = useAppStore.getState();
    const loop = isLoopPlan({ roundTrip: s.roundTrip, waypoints: wps });
    const strict = !!s.activeRoute?.strictPaved;
    if (strict && loop) {
      s.set({ routeDirty: false });
      notify(t('urban.noPaved'), 'warning');
      return;
    }
    if (wps.length < 2 && !loop) {
      notify(t('planner.needTwo'), 'info');
      return;
    }
    s.set({ routeDirty: false, loops: null });
    running.current?.abort();
    const abort = new AbortController();
    running.current = loop ? abort : null;
    // TanStack Query runs per-call callbacks only for the latest mutate(): older responses are dropped.
    mutate(
      {
        req: {
          waypoints: (loop ? wps.slice(0, 1) : wps).map((w) => w.position),
          rideType: s.rideType,
          preference: s.preference,
          roundTrip: s.roundTrip,
          engine: strict ? 'brouter' : engine ?? undefined,
          strictPaved: strict,
          ...(loop ? { targetDistance: s.targetKm * 1000, ...(wps.length > 1 ? { via: wps.slice(1).map((w) => w.position) } : {}) } : {}),
        },
        loops: loop ? { abort, onCandidate: (c) => handleLoop(c, wps, fit, abort) } : null,
      },
      {
        onSuccess: (res) => {
          if (!strict) return handleResult(res, wps, fit);
          const points = wps.map(w => w.position);
          if (s.roundTrip) points.push(points[0]);
          const candidates = res.candidates.filter(c => pavedTransfer(c, points))
            .map(c => ({ ...c, variantCode: 'brouter.paved' }));
          if (!candidates.length) return notify(t('urban.noPaved'), 'warning');
          handleResult({ ...res, candidates }, wps, fit);
        },
        onError: (e) => {
          if (!samePoints(useAppStore.getState().waypoints, wps)) return;
          const retry = { label: t('planner.retry'), onClick: () => latest.current.calculate(undefined, fit) };
          if (e instanceof ApiError && (e.code === 'network' || e.code === 'timeout')) {
            // Phones drop requests when the browser goes to the background: recalculate on return.
            interrupted.current = true;
            notify(t('planner.interrupted'), 'warning', retry);
          } else {
            notify(apiErrorText(e, t), 'error', retry);
          }
        },
      },
    );
  };

  const goTo = async (dest: NamedPoint, from?: NamedPoint) => {
    const seq = ++goToSeq.current;
    setLocatingLoop(null);
    setLocatingTo(from ? null : dest.position);
    // a chosen start needs no location, so the browser is not asked for it
    const here = from ? null : await currentPosition();
    if (seq !== goToSeq.current) return; // another destination was chosen meanwhile
    setLocatingTo(null);
    const st = useAppStore.getState();
    if (st.tab !== 'map') return; // the user went on to another panel
    const known = from?.position ?? here;
    if (known && haversine(known, dest.position) < ARRIVED_M) {
      notify(t('home.arrived', { name: dest.name }), 'info');
      return;
    }
    const home = st.places.find((p) => p.kind === 'home' && p.position);
    const fromHome = !known && home?.position && haversine(home.position, dest.position) >= ARRIVED_M ? home : null;
    const end: Waypoint = { id: newWaypointId(), position: dest.position, name: dest.name, autoName: false };
    const start: Waypoint | null = from
      ? { id: newWaypointId(), position: from.position, name: from.name, autoName: false }
      : here
        ? { id: newWaypointId(), position: here, name: t('planner.myLocation'), autoName: true, fromLocation: true }
        : fromHome
          ? { id: newWaypointId(), position: fromHome.position!, name: fromHome.name ?? t('home.kind.home'), autoName: false }
          : null;
    if (!start) {
      // nowhere to start from: show the destination and say what is missing, keep the current plan
      st.fitTo([...dest.position, ...dest.position]);
      notify(t('home.needStart'), 'warning');
      return;
    }
    const wps = [start, end];
    st.set({
      tab: 'planner',
      planEdit: false,
      sheet: 'half',
      plannerMode: 'auto',
      tripOpen: false,
      roundTrip: false,
      waypoints: wps,
      manualLine: [],
      candidates: [],
      selectedCandidateId: null,
      activeRoute: null,
      selectedSectionId: null,
      routeDirty: false,
    });
    const b = linesBounds([wps.map((w) => w.position)]);
    if (b) st.fitTo(b);
    if (fromHome) notify(t('home.fromHome', { name: start.name }), 'info');
    latest.current.calculate(wps, true);
    if (here) void nameWaypoint(start.id);
  };

  const goLoop = async (km: number) => {
    const seq = ++goToSeq.current;
    setLocatingTo(null);
    const now = useAppStore.getState();
    const from = loopStart(now.loopFrom, now.places);
    const center = from === 'center' ? mapCenter() : null;
    const chosen = typeof from === 'object' ? from : null;
    // the browser is asked for the location only when the loop starts there
    const locate = !center && !chosen;
    if (locate) setLocatingLoop(km);
    const here = locate ? await currentPosition() : null;
    if (seq !== goToSeq.current) return; // something else was chosen meanwhile
    setLocatingLoop(null);
    const st = useAppStore.getState();
    if (st.tab !== 'map') return; // the user went on to another panel
    const home = !locate || here ? null : st.places.find((p) => p.kind === 'home' && p.position);
    const place = chosen ?? home;
    const position = center ?? here ?? place?.position;
    if (!position) {
      notify(t('home.needStart'), 'warning');
      return;
    }
    const start: Waypoint = here
      ? { id: newWaypointId(), position, name: t('planner.myLocation'), autoName: true, fromLocation: true }
      : center
        ? { id: newWaypointId(), position, name: t('home.dialog.mapCenter'), autoName: true }
        : { id: newWaypointId(), position, name: place?.name ?? t(`home.kind.${place?.kind ?? 'home'}`), autoName: false };
    st.set({
      tab: 'planner',
      planEdit: false,
      sheet: 'half',
      plannerMode: 'auto',
      tripOpen: false,
      roundTrip: true,
      targetKm: km,
      waypoints: [start],
      manualLine: [],
      candidates: [],
      selectedCandidateId: null,
      activeRoute: null,
      selectedSectionId: null,
      routeDirty: false,
    });
    st.fitTo([...position, ...position]);
    if (home) notify(t('home.fromHome', { name: start.name }), 'info');
    latest.current.calculate([start], true);
    if (here || center) void nameWaypoint(start.id);
  };

  // Stable callbacks over the current closures, so the map does not rebuild its markers on every render.
  const latest = useRef({ calculate, selectCandidate, goTo, goLoop });
  latest.current = { calculate, selectCandidate, goTo, goLoop };

  // After a dropped connection, recalculate as soon as the page is visible again.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !interrupted.current) return;
      interrupted.current = false;
      useAppStore.getState().set({ routeDirty: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, []);

  // Automatic (re)calculation once there are two points, whenever points or options change.
  // Outside the planner only on the home screen and in the menu, and never over an opened GPX file.
  const active = tab === 'planner' || ((tab === 'map' || tab === 'menu') && !gpxShown);
  useEffect(() => {
    const enough = waypoints.length >= 2 || (roundTrip && waypoints.length === 1);
    if (!active || !routeDirty || plannerMode !== 'auto' || !routingAvailable || !enough) return;
    const timer = setTimeout(() => latest.current.calculate(undefined, false), 700);
    return () => clearTimeout(timer);
  }, [active, routeDirty, waypoints, roundTrip, rideType, preference, engine, plannerMode, routingAvailable]);

  const stableCalculate = useCallback<RoutePlanner['calculate']>((w, f) => latest.current.calculate(w, f), []);
  const stableSelect = useCallback<RoutePlanner['selectCandidate']>((c) => latest.current.selectCandidate(c), []);
  const stableGoTo = useCallback<RoutePlanner['goTo']>((d, from) => void latest.current.goTo(d, from), []);
  const stableGoLoop = useCallback<RoutePlanner['goLoop']>((km) => void latest.current.goLoop(km), []);
  const value = useMemo(
    () => ({ calculate: stableCalculate, calculating: isPending, selectCandidate: stableSelect, goTo: stableGoTo, locatingTo, goLoop: stableGoLoop, locatingLoop }),
    [stableCalculate, isPending, stableSelect, stableGoTo, locatingTo, stableGoLoop, locatingLoop],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
