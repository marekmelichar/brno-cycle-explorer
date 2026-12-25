import { describe, expect, it } from 'vitest';
import type { LngLat } from '@bce/shared';
import { chainedTurn, destination, nextTurn, turnCue, turnsAlong, type TurnCue } from '../src';

const at = (d: number): LngLat => destination([16.6, 49.2], 90, d);
const line = [0, 300, 330, 1000, 1500].map(at);
const turns = turnsAlong(line, [{ i: 1, kind: 'left' }, { i: 2, kind: 'right' }, { i: 3, kind: 'slight_left' }, { i: 99, kind: 'left' }]);

/** Rides from the start to the end and returns what was announced. */
function ride(speed: number, step: number) {
  const said: TurnCue[] = [];
  for (let d = 0; d <= 1500; d += step) {
    const c = turnCue(turns, d, speed, said[said.length - 1] ?? null);
    if (c) said.push(c);
  }
  return said;
}

describe('turns of a ride', () => {
  it('places them along the line and drops those outside it', () => {
    expect(turns.map((t) => Math.round(t.d))).toEqual([300, 330, 1000]);
    expect(turnsAlong(line, null)).toEqual([]);
  });
  it('shows the next one until it is safely behind', () => {
    expect(nextTurn(turns, 0)).toBe(0);
    expect(nextTurn(turns, 305)).toBe(0);
    expect(nextTurn(turns, 312)).toBe(1);
    expect(nextTurn(turns, 1100)).toBe(-1);
    expect(chainedTurn(turns, 0)).toMatchObject({ kind: 'right' });
    expect(chainedTurn(turns, 1)).toBeNull();
  });
  it('announces every turn ahead and at the place, never twice', () => {
    const said = ride(5, 5);
    expect(said.map((c) => [c.i, c.stage])).toEqual([[0, 1], [0, 2], [1, 2], [2, 1], [2, 2]]);
    expect(said[0].distance).toBeCloseTo(125, -1);
    expect(said[1].distance).toBeLessThanOrEqual(30);
  });
  it('speaks sooner to a faster rider and copes with sparse positions', () => {
    expect(ride(8, 5)[0].distance).toBeGreaterThan(ride(3, 5)[0].distance);
    expect(new Set(ride(5, 60).map((c) => c.i))).toContain(2);
    expect(turnCue(turns, 290, null, null)).toMatchObject({ i: 0, stage: 2 });
  });
});
