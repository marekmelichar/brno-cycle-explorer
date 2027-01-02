import { chainedTurn, turnCue, type RideTurn, type TurnCue } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { OFF_ROUTE_MS, rerouteDue, type RerouteTry, type Ride } from './ride';

/**
 * Decides what to announce and when to recalculate. Nothing here runs on a timer: with the display off timers are not
 * reliable, so the caller passes the time. The app asks with every position, the web also every second; asking again
 * with nothing new says nothing again.
 */
export interface Guide {
  /** The last announced turn. */
  cue: Pick<TurnCue, 'i' | 'stage'> | null;
  arrived: boolean;
  offSince: number | null;
  offSaid: boolean;
}
export const NEW_GUIDE: Guide = { cue: null, arrived: false, offSince: null, offSaid: false };

export type GuideEvent =
  /** `silent`: announced a moment ago as "and then", repeating it would only talk over the first one. */
  | { kind: 'turn'; cue: TurnCue; silent: boolean }
  | { kind: 'arrived' }
  | { kind: 'off' };

/** This close to the end the ride is announced as finished. */
const ARRIVED_M = 30;

/** `total` = metres of the whole route, `now` = milliseconds. */
export function guideRide(guide: Guide, { ride, turns, total, now }: { ride: Ride; turns: RideTurn[]; total: number; now: number }): { guide: Guide; event: GuideEvent | null } {
  const located = ride.signal === 'ok' && ride.d !== null;
  if (!located || !ride.onRoute) {
    const offSince = located ? guide.offSince ?? now : null;
    const isDue = offSince !== null && !guide.offSaid && now - offSince >= OFF_ROUTE_MS;
    return { guide: { ...guide, offSince, offSaid: offSince !== null && (guide.offSaid || isDue) }, event: isDue ? { kind: 'off' } : null };
  }
  const on: Guide = { ...guide, offSince: null, offSaid: false };
  if (!ride.fix || ride.d === null) return { guide: on, event: null };
  if (total && total - ride.d <= ARRIVED_M) return { guide: { ...on, arrived: true }, event: guide.arrived ? null : { kind: 'arrived' } };
  const cue = turnCue(turns, ride.d, ride.fix.speed, guide.cue);
  if (!cue) return { guide: on, event: null };
  const isKnown = guide.cue?.stage === 2 && guide.cue.i === cue.i - 1 && !!chainedTurn(turns, cue.i - 1);
  return { guide: { ...on, cue }, event: { kind: 'turn', cue, silent: isKnown && !chainedTurn(turns, cue.i) } };
}

/** Whether to recalculate now; `since` = when the rider left the route, as returned the last time. */
export function watchLeft(since: number | null, { left, now, p, last }: { left: boolean; now: number; p: LngLat | null; last: RerouteTry | null }): { since: number | null; due: boolean } {
  if (!left) return { since: null, due: false };
  const from = since ?? now;
  return { since: from, due: !!p && rerouteDue({ offMs: now - from, now, p, last }) };
}
