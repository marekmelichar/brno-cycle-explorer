import { pavedTransfer } from '@bce/geo';
import { useEffect, useMemo, useRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { chainedTurn, nextTurn, samplePoints, turnsAlong, type RideTurn } from '@bce/geo';
import type { TFunction } from 'i18next';
import { NEW_GUIDE, advanceRide, cueText, guideRide, leftRoute, remaining, remainingTargets, rideTargets, vibratePattern, watchLeft, wayText, type RerouteTry, type Translate } from '@bce/ride';
import { useNotify } from '../components/Notifier';
import { useI18n } from '../i18n';
import { api, apiErrorText } from '../services/api';
import { storeRide } from '../services/ride';
import { speak, stopSpeech, vibrate } from '../services/rideVoice';
import { loadTurnWays } from '../services/streetNames';
import { routeOfCandidate } from '../services/variant';
import { useAppStore } from '../store/useAppStore';
import { useAppConfig } from './data';
import { routeKey } from './useRouteSlope';
import type { Trip } from './useTrip';

const translate = (t: TFunction): Translate => (key, values) => t(key, values ?? {});

/** How often to look whether the rider is off the route for too long: standing there brings no new position. */
const OFF_CHECK_MS = 1000;

export interface Navigation {
  turn: RideTurn;
  /** Metres to the turn. */
  distance: number;
  way: string | null;
  then: RideTurn | null;
}

/** The next turn of the ride, announced by voice and vibration on the way. */
export function useNavigation(trip: Trip | null): { hasTurns: boolean; next: Navigation | null } {
  const { t, lang } = useI18n();
  const ride = useAppStore((s) => s.ride);
  const voice = useAppStore((s) => s.rideVoice);
  const route = trip?.route;
  const points = trip?.points;
  const turns = useMemo(() => (route ? turnsAlong(route.lines[0] ?? [], route.turns) : []), [route]);
  const { data: ways } = useQuery({
    queryKey: ['turn-ways', route && routeKey(route.lines)],
    enabled: turns.length > 0 && !!points,
    staleTime: Infinity,
    retry: 2,
    queryFn: () => loadTurnWays(turns, points!, route!.osm, route!.engineDistance ? route!.engineDistance / points![points!.length - 1].d : 1),
  });
  const guide = useRef(NEW_GUIDE);
  useEffect(() => {
    guide.current = NEW_GUIDE;
  }, [turns]);

  const say = (text: string) => voice && speak(text, lang);
  const total = points?.[points.length - 1].d ?? 0;
  const announce = useRef<() => void>(() => undefined);
  announce.current = () => {
    if (!ride) return;
    const next = guideRide(guide.current, { ride, turns, total, now: Date.now() });
    guide.current = next.guide;
    const { event } = next;
    if (event?.kind === 'arrived') say(t('ride.finished'));
    else if (event?.kind === 'off') {
      say(t('ride.say.off'));
      vibrate(vibratePattern('off', 2));
    } else if (event) {
      if (!event.silent) say(cueText(event.cue, turns, ways, translate(t)));
      vibrate(vibratePattern(turns[event.cue.i].kind, event.cue.stage));
    }
  };
  const off = !!ride && ride.signal === 'ok' && !ride.onRoute && ride.d !== null;
  useEffect(() => announce.current(), [ride?.fix, off, turns]);
  useEffect(() => {
    if (!off) return;
    const timer = setInterval(() => announce.current(), OFF_CHECK_MS);
    return () => clearInterval(timer);
  }, [off]);
  useEffect(() => stopSpeech, []);

  const i = ride?.d == null || !ride.onRoute ? -1 : nextTurn(turns, ride.d);
  return {
    hasTurns: turns.length > 0,
    next: i < 0 ? null : { turn: turns[i], distance: Math.max(0, turns[i].d - ride!.d!), way: wayText(ways?.[i], translate(t)), then: chainedTurn(turns, i) },
  };
}

/**
 * A new way from the current position through the rest of the plan; the plan itself stays as it was.
 * Comes on its own when the rider leaves the route, and at once with the button.
 */
export function useReroute(trip: Trip | null) {
  const { t, lang } = useI18n();
  const notify = useNotify();
  const { data: config } = useAppConfig();
  const { mutate, isPending } = useMutation({
    mutationFn: api.route,
    networkMode: 'always', // without a signal fail now, do not wait and then start from an old place
  });
  const last = useRef<RerouteTry | null>(null);
  const reroute = (auto = false) => {
    const s = useAppStore.getState();
    const { ride, activeRoute } = s;
    if (!ride?.fix || !trip || !activeRoute) return;
    const targets = remainingTargets(trip.points, ride.targets ?? rideTargets(trip.points, s.waypoints), ride.d);
    const waypoints = [ride.fix.p, ...targets];
    const attempt: RerouteTry = (last.current = { at: Date.now(), p: ride.fix.p, ok: false });
    const engine = config?.routing.engines.some((e) => e.id === s.engine) ? s.engine : config?.routing.defaultEngine;
    mutate(
      { waypoints, rideType: s.rideType, preference: s.preference, roundTrip: false, engine: activeRoute.strictPaved ? 'brouter' : engine ?? undefined, strictPaved: activeRoute.strictPaved },
      {
        onSuccess: (res) => {
          const now = useAppStore.getState();
          // ended, or another route meanwhile
          if (!now.ride?.fix || now.activeRoute !== activeRoute) return;
          if (auto && now.ride.onRoute) return; // found the way back meanwhile
          const c = res.candidates.find((x) => x.variantCode === activeRoute.variantCode) ?? res.candidates[0];
          if (!c) return auto ? undefined : notify(t('planner.noRoute'), 'warning');
          if (activeRoute.strictPaved && !pavedTransfer(c, waypoints)) return auto ? undefined : notify(t('urban.noPaved'), 'warning');
          attempt.ok = true;
          const route = { ...routeOfCandidate(c, t), strictPaved: activeRoute.strictPaved };
          const next = { ...advanceRide({ ...now.ride, d: null }, samplePoints(route.lines, 25), now.ride.fix), targets, planned: now.ride.planned ?? activeRoute, follow: true };
          now.set({ activeRoute: route, ride: next });
          storeRide({ route, waypoints: now.waypoints, d: next.d, targets, planned: next.planned });
          if (now.rideVoice) speak(t('ride.say.rerouted'), lang);
        },
        // on its own it just tries again later
        onError: (e) => auto || notify(apiErrorText(e, t), 'error'),
      },
    );
  };

  const ride = useAppStore((s) => s.ride);
  const left = !!ride && !!trip && trip.route.kind === 'calculated' && leftRoute(ride, remaining(trip, ride.d).finished);
  const since = useRef<number | null>(null);
  const check = useRef<() => void>(() => undefined);
  check.current = () => {
    const next = watchLeft(since.current, { left, now: Date.now(), p: ride?.fix?.p ?? null, last: last.current });
    since.current = next.since;
    if (next.due && !isPending && navigator.onLine) reroute(true);
  };
  useEffect(() => {
    check.current();
    if (!left) return;
    const timer = setInterval(() => check.current(), OFF_CHECK_MS);
    return () => clearInterval(timer);
  }, [left]);
  return { reroute: () => reroute(), rerouting: isPending };
}
