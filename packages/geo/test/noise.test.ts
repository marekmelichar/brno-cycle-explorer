import { describe, expect, it } from 'vitest';
import type { LngLat } from '@bce/shared';
import { classRuns, esriRingsToMultiPolygon, noiseBand, pointInRing, ringArea, summarizeNoise } from '../src';

describe('noise', () => {
  it('bands', () => {
    expect(noiseBand(null).id).toBe('quiet');
    expect(noiseBand(50).id).toBe('db50');
    expect(noiseBand(67).id).toBe('db65');
    expect(noiseBand(89).id).toBe('db80');
  });

  it('groups Esri rings into polygons with their holes', () => {
    const cw = (x0: number, y0: number, s: number) => [[x0, y0], [x0, y0 + s], [x0 + s, y0 + s], [x0 + s, y0], [x0, y0]]; // clockwise = Esri outer
    const ccw = (x0: number, y0: number, s: number) => [...cw(x0, y0, s)].reverse(); // Esri hole
    const mp = esriRingsToMultiPolygon([cw(0, 0, 10), ccw(2, 2, 2), cw(20, 0, 5), cw(3, 3, 0.5) /* island in the hole */]);
    expect(mp).toHaveLength(3);
    const big = mp.find((p) => p.length === 2)!;
    expect(ringArea(big[0])).toBeGreaterThan(0); // outer CCW (RFC 7946)
    expect(ringArea(big[1])).toBeLessThan(0); // hole CW
    expect(pointInRing(3, 3, big[1])).toBe(true);
  });

  it('splits a line into runs and summarises quiet/loud shares', () => {
    const line: LngLat[] = [
      [16.6, 49.2],
      [16.6138, 49.2], // ~1 km east
    ];
    // loud (70 dB) between lon 16.604 and 16.608, a 5 m "blip" at 16.611 that must be absorbed
    const cls = (p: LngLat) => (p[0] > 16.604 && p[0] < 16.608 ? 'db70' : p[0] > 16.611 && p[0] < 16.61107 ? 'db55' : 'quiet');
    const runs = classRuns([line], cls);
    expect(runs.map((r) => r.classId)).toEqual(['quiet', 'db70', 'quiet']);
    for (let i = 1; i < runs.length; i++) expect(runs[i].coordinates[0]).toEqual(runs[i - 1].coordinates.at(-1));
    const s = summarizeNoise(runs);
    expect(s.loudShare).toBeGreaterThan(0.25);
    expect(s.loudShare).toBeLessThan(0.35);
    expect(s.quietShare + s.loudShare).toBeCloseTo(1, 5);
  });
});
