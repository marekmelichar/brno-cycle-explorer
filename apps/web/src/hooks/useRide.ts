import { useEffect, useRef } from 'react';
import { useMediaQuery } from '@mui/material';
import { exposureRuns } from '@bce/geo';
import { advanceRide, newRide, type RideSignal } from '@bce/ride';
import { forgetRide, readStoredRide, storeRide } from '../services/ride';
import { osmScale } from '../services/osm';
import { finishRecording, recordFix, recordWays, resumeRecording, startRecording } from '../services/rideLog';
import { tripTitle } from '../services/tripTitle';
import i18n from '../i18n';
import { notify } from '../components/Notifier';
import { useActiveAnalysis } from './data';
import { routeKey } from './useRouteSlope';
import { refreshRides, showRide } from './useRides';
import { unlockSpeech } from '../services/rideVoice';
import { linesBounds } from '../services/geometry';
import { useAppStore } from '../store/useAppStore';
import type { Trip } from './useTrip';

export const useRiding = () => useAppStore((s) => s.ride !== null && s.tripOpen && !!s.activeRoute);
/** Riding is for the device on the handlebars, not for a desk. */
export const useCanRide = () => useMediaQuery('(max-width:899px), (pointer: coarse)');

const ERRORS: Record<number, RideSignal> = { 1: 'denied', 2: 'unavailable', 3: 'unavailable' };

/** Follows the GPS while the ride is on; `attempt` starts the watch again. */
export function useRideTracking(trip: Trip | null, attempt: number) {
  const points = useRef(trip?.points);
  points.current = trip?.points;
  const saved = useRef(0);
  const route = useAppStore((s) => s.activeRoute);
  const analysis = useActiveAnalysis();
  useEffect(() => {
    if (route && analysis) recordWays(routeKey(route.lines), exposureRuns(analysis.sections, route.osm, osmScale(route, analysis)));
  }, [route, analysis]);
  useEffect(() => {
    const { set } = useAppStore.getState();
    const signal = (v: RideSignal) => {
      const { ride } = useAppStore.getState();
      if (ride) set({ ride: { ...ride, signal: v } });
    };
    if (!('geolocation' in navigator)) return signal('unavailable');
    signal('waiting');
    const id = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        const s = useAppStore.getState();
        if (!s.ride) return;
        recordFix([coords.longitude, coords.latitude], coords.accuracy, timestamp);
        if (!points.current) return;
        const ride = advanceRide(s.ride, points.current, { p: [coords.longitude, coords.latitude], accuracy: coords.accuracy, heading: coords.heading, speed: coords.speed });
        set({ ride });
        if (s.activeRoute && Date.now() - saved.current > 10_000) {
          saved.current = Date.now();
          storeRide({ route: s.activeRoute, waypoints: s.waypoints, d: ride.d, targets: ride.targets, planned: ride.planned });
        }
      },
      (e) => signal(e.code !== 1 && useAppStore.getState().ride?.fix ? 'lost' : ERRORS[e.code] ?? 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [attempt]);
}

/** Keeps the display on; the system releases the lock whenever the page is hidden. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const request = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (over) void l.release();
        else lock = l;
      } catch {
        // low battery or not allowed: the ride works, only the display goes off as usual
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, []);
}

export function startRide() {
  const s = useAppStore.getState();
  if (!s.activeRoute) return;
  if (s.rideVoice) unlockSpeech();
  startRecording(tripTitle(s.activeRoute, s.waypoints, i18n.t));
  s.set({ ride: newRide(s.tripOpen), tripOpen: true, tripAt: null, selectedSectionId: null, selectedFeatureId: null, cycleDetail: null });
  storeRide({ route: s.activeRoute, waypoints: s.waypoints, d: null });
}

export function endRide() {
  const s = useAppStore.getState();
  forgetRide();
  const route = s.ride?.planned ?? s.activeRoute;
  const done = finishRecording();
  if (done) {
    // what was ridden, instead of the plan; that waits on the first screen
    showRide(done.ride);
    done.saved.then(refreshRides, () => notify(i18n.t('rides.notSaved'), 'error'));
    s.set({ ride: null, activeRoute: route, tripOpen: false, tab: 'rides', rideOpen: done.ride.id, sheet: 'half' });
    return;
  }
  s.set({ ride: null, activeRoute: route, tripOpen: !!s.ride?.fromTrip, sheet: 'half' });
  const b = route && linesBounds(route.lines);
  if (b) s.fitTo(b);
}

/** On start-up: the page was closed during a ride, so go on with it. */
export function useRideRecovery() {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const r = readStoredRide();
    // a shared link opened in the same tab is a new plan
    if (!r || useAppStore.getState().waypoints.length) return;
    if (r.log) resumeRecording(r.log);
    else startRecording(tripTitle(r.route, r.waypoints, i18n.t));
    useAppStore.getState().set({ tab: 'planner', activeRoute: r.route, waypoints: r.waypoints, routeDirty: false, tripOpen: true, ride: newRide(true, r.d, { targets: r.targets ?? null, planned: r.planned ?? null }) });
  }, []);
}
