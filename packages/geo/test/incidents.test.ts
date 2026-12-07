import { describe, expect, it } from 'vitest';
import type { LngLat } from '@bce/shared';
import { pointsOnRoute } from '../src/incidents';
import { destination } from '../src/distance';

// a 2 km route heading east from Brno centre, then 1 km north
const A: LngLat = [16.6, 49.19];
const B = destination(A, 90, 2000);
const C = destination(B, 0, 1000);
const route: LngLat[][] = [[A, B, C]];
const at = (from: LngLat, bearing: number, m: number, off = 0) => {
  const p = destination(from, bearing, m);
  return off ? destination(p, bearing + 90, off) : p;
};

describe('pointsOnRoute', () => {
  it('keeps points within the distance, ordered along the route, with distances', () => {
    const pts = [
      { id: 'north-leg', position: at(B, 0, 500, 12) }, // 500 m up the second leg, 12 m aside
      { id: 'east-leg', position: at(A, 90, 800, -20) }, // 800 m along, 20 m north
      { id: 'too-far', position: at(A, 90, 1200, 60) }, // 60 m aside
      { id: 'elsewhere', position: [16.5, 49.25] as LngLat },
    ];
    const r = pointsOnRoute(route, pts, 30);
    expect(r.map((x) => x.item.id)).toEqual(['east-leg', 'north-leg']);
    expect(r[0].distance).toBeGreaterThanOrEqual(19);
    expect(r[0].distance).toBeLessThanOrEqual(21);
    expect(r[0].along).toBeGreaterThan(780);
    expect(r[0].along).toBeLessThan(820);
    expect(r[1].along).toBeGreaterThan(2480);
    expect(r[1].along).toBeLessThan(2520);
  });

  it('counts a point on an out-and-back once, at the first pass', () => {
    const back: LngLat[][] = [[A, B], [B, A]];
    const r = pointsOnRoute(back, [{ position: at(A, 90, 600) }]);
    expect(r).toHaveLength(1);
    expect(r[0].along).toBeGreaterThan(580);
    expect(r[0].along).toBeLessThan(620);
  });

  it('handles empty input', () => {
    expect(pointsOnRoute([], [{ position: A }])).toEqual([]);
    expect(pointsOnRoute(route, [])).toEqual([]);
  });
});
