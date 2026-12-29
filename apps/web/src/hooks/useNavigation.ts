import { pavedTransfer } from '@bce/geo';
import { useEffect, useMemo, useRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { chainedTurn, nextTurn, samplePoints, turnCue, turnsAlong, type RideTurn, type TurnCue } from '@bce/geo';
import type { TFunction } from 'i18next';
import { useNotify } from '../components/Notifier';
import { useI18n } from '../i18n';
import { api, apiErrorText } from '../services/api';
import { OFF_ROUTE_MS, advanceRide, leftRoute, remaining, remainingTargets, rerouteDue, rideTargets, storeRide, type RerouteTry } from '../services/ride';
import { speak, stopSpeech, vibrate, vibratePattern } from '../services/rideVoice';
import { loadTurnWays, type TurnWay } from '../services/streetNames';
import { routeOfCandidate } from '../services/variant';
import { useAppStore } from '../store/useAppStore';
import { useAppConfig } from './data';
import { routeKey } from './useRouteSlope';
import type { Trip } from './useTrip';

export const wayText = (w: TurnWay | undefined, t: TFunction) => w?.name ?? (w?.kind ? t(`ride.way.${w.kind}`) : null);
/** Tens of metres; the GPS does not know more. */
export const roundMetres = (m: number) => (m < 100 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50);

function cueText(cue: TurnCue, turns: RideTurn[], ways: TurnWay[] | undefined, t: TFunction): string {
  const turn = turns[cue.i];
  const then = cue.stage === 2 ? chainedTurn(turns, cue.i) : null;
  const what = t(`ride.turn.${turn.kind}`, { n: turn.exit });
  return [
    t(cue.stage === 2 ? 'ride.say.now' : 'ride.say.ahead', { m: roundMetres(cue.distance), what }),
    wayText(ways?.[cue.i], t),
    then && t('ride.say.then', { what: t(`ride.turn.${then.kind}`, { n: then.exit }) }),
  ].filter(Boolean).join(', ');
}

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
  const last = useRef<TurnCue | null>(null);
  const arrived = useRef(false);
  useEffect(() => {
    last.current = null;
    arrived.current = false;
  }, [turns]);

  const say = (text: string) => voice && speak(text, lang);
  const total = points?.[points.length - 1].d ?? 0;
  useEffect(() => {
    if (!ride?.fix || ride.signal !== 'ok' || !ride.onRoute || ride.d === null) return;
    if (total && total - ride.d <= 30) {
      if (!arrived.current) say(t('ride.finished'));
      arrived.current = true;
      return;
    }
    const cue = turnCue(turns, ride.d, ride.fix.speed, last.current);
    if (!cue) return;
    // announced a moment ago as "and then": repeating it would only talk over the first one
    const known = last.current?.stage === 2 && last.current.i === cue.i - 1 && !!chainedTurn(turns, cue.i - 1);
    last.current = cue;
    if (!known || chainedTurn(turns, cue.i)) say(cueText(cue, turns, ways, t));
    vibrate(vibratePattern(turns[cue.i].kind, cue.stage));
    // only a new position can bring a new announcement
  }, [ride?.fix, turns]);

  const off = !!ride && ride.signal === 'ok' && !ride.onRoute && ride.d !== null;
  useEffect(() => {
    if (!off) return;
    const timer = setTimeout(() => {
      say(t('ride.say.off'));
      vibrate(vibratePattern('off', 2));
    }, OFF_ROUTE_MS);
    return () => clearTimeout(timer);
  }, [off]);
  useEffect(() => stopSpeech, []);

  const i = ride?.d == null || !ride.onRoute ? -1 : nextTurn(turns, ride.d);
  return {
    hasTurns: turns.length > 0,
    next: i < 0 ? null : { turn: turns[i], distance: Math.max(0, turns[i].d - ride!.d!), way: wayText(ways?.[i], t), then: chainedTurn(turns, i) },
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
  const tick = useRef<(offMs: number) => void>(() => undefined);
  tick.current = (offMs) => {
    const p = useAppStore.getState().ride?.fix?.p;
    if (p && !isPending && navigator.onLine && rerouteDue({ offMs, now: Date.now(), p, last: last.current })) reroute(true);
  };
  useEffect(() => {
    if (!left) return;
    const since = Date.now();
    const timer = setInterval(() => tick.current(Date.now() - since), 1000);
    return () => clearInterval(timer);
  }, [left]);
  return { reroute: () => reroute(), rerouting: isPending };
}
