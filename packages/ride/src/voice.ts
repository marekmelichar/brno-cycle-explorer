import { chainedTurn, type RideTurn, type TurnCue } from '@bce/geo';
import type { TurnKind } from '@bce/shared';

/** The texts stay with the app. */
export type Translate = (key: string, values?: Record<string, string | number | undefined>) => string;

/** Ways named by their kind when they have no name of their own. */
export const WAY_KINDS = ['cycleway', 'path', 'pedestrian', 'steps', 'track'] as const;
export type WayKind = (typeof WAY_KINDS)[number];
/** Where a turn leads: the name of the street, or at least what kind of way it is. */
export interface TurnWay {
  name: string | null;
  kind: WayKind | null;
}

export const wayText = (w: TurnWay | undefined, t: Translate) => w?.name ?? (w?.kind ? t(`ride.way.${w.kind}`) : null);
/** Tens of metres; the GPS does not know more. */
export const roundMetres = (m: number) => (m < 100 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50);

/** What the voice says about a turn. */
export function cueText(cue: TurnCue, turns: RideTurn[], ways: TurnWay[] | undefined, t: Translate): string {
  const turn = turns[cue.i];
  const then = cue.stage === 2 ? chainedTurn(turns, cue.i) : null;
  const what = t(`ride.turn.${turn.kind}`, { n: turn.exit });
  return [
    t(cue.stage === 2 ? 'ride.say.now' : 'ride.say.ahead', { m: roundMetres(cue.distance), what }),
    wayText(ways?.[cue.i], t),
    then && t('ride.say.then', { what: t(`ride.turn.${then.kind}`, { n: then.exit }) }),
  ].filter(Boolean).join(', ');
}

/** Two short pulses = left, one long = right, readable without looking or hearing. */
export function vibratePattern(kind: TurnKind | 'off', stage: 1 | 2): number[] {
  if (kind === 'off') return [100, 80, 100, 80, 100, 80, 100];
  if (stage === 1) return [80];
  if (/left/.test(kind)) return [150, 120, 150];
  return /right/.test(kind) ? [500] : [150];
}
