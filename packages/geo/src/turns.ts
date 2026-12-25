import type { LngLat, RouteTurn } from '@bce/shared';
import { haversine } from './distance';

/** A turn placed on the ride: metres from the start of the line. */
export interface RideTurn extends RouteTurn {
  d: number;
}

export function turnsAlong(line: LngLat[], turns: RouteTurn[] | null | undefined): RideTurn[] {
  if (!turns?.length) return [];
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1] + haversine(line[i - 1], line[i]));
  return turns.filter((t) => t.i < at.length).map((t) => ({ ...t, d: at[t.i] }));
}

/** A turn is over this far behind it: the GPS is late, and the arrow must not vanish in the crossing. */
const PASSED_M = 8;
/** Turns closer together than this are announced together. */
const CHAIN_M = 40;

/** Index of the next turn, -1 after the last one. */
export const nextTurn = (turns: RideTurn[], d: number) => turns.findIndex((t) => t.d >= d - PASSED_M);

/** The turn that follows so soon after this one that there is no time to announce it separately. */
export function chainedTurn(turns: RideTurn[], i: number): RideTurn | null {
  const next = turns[i + 1];
  return next && next.d - turns[i].d <= CHAIN_M ? next : null;
}

export interface TurnCue {
  i: number;
  /** 1 = get ready, 2 = now. */
  stage: 1 | 2;
  distance: number;
}

/**
 * Whether to announce the next turn at this moment. Early enough at any speed (m/s): some 25 s ahead
 * and again right before it. `last` is the previous announcement, so nothing is said twice.
 */
export function turnCue(turns: RideTurn[], d: number, speed: number | null, last: Pick<TurnCue, 'i' | 'stage'> | null): TurnCue | null {
  const i = nextTurn(turns, d);
  if (i < 0) return null;
  const v = speed ?? 4;
  const distance = Math.max(0, turns[i].d - d);
  const stage = distance <= Math.min(45, Math.max(20, v * 6)) ? 2 : distance <= Math.min(200, Math.max(80, v * 25)) ? 1 : 0;
  if (!stage || (last?.i === i && last.stage >= stage)) return null;
  return { i, stage, distance };
}
