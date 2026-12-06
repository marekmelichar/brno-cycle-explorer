import { describe, expect, it } from 'vitest';
import type { LngLat } from '@bce/shared';
import { haversine, resample, slopeClass, slopeRuns } from '../src';

// 2 km due east from Brno; distance along the line ≈ (lon - lon0) * 72.7 km
const line: LngLat[] = [
  [16.6, 49.2],
  [16.6275, 49.2],
];
const lon0 = 16.6;
const metres = (p: LngLat) => haversine([lon0, 49.2], [p[0], 49.2]);

describe('slope', () => {
  it('classifies gradients', () => {
    expect(slopeClass(0).id).toBe('flat');
    expect(slopeClass(-7).id).toBe('steep_down');
    expect(slopeClass(6).id).toBe('moderate');
    expect(slopeClass(15).id).toBe('very_steep');
  });

  it('resamples without changing the geometry ends', () => {
    const r = resample(line, 20);
    expect(r[0].p).toEqual(line[0]);
    expect(r.at(-1)!.p).toEqual(line[1]);
    expect(r.at(-1)!.d).toBeCloseTo(haversine(line[0], line[1]), 3);
    expect(Math.max(...r.slice(1).map((x, i) => x.d - r[i].d))).toBeLessThanOrEqual(20.0001);
  });

  it('flat → climb 6 % → descent 3 %, in the direction of travel', () => {
    // 0–600 m flat, 600–1200 m +6 %, 1200–2000 m −3 %
    const ele = (p: LngLat) => {
      const d = metres(p);
      if (d < 600) return 200;
      if (d < 1200) return 200 + (d - 600) * 0.06;
      return 236 - (d - 1200) * 0.03;
    };
    const runs = slopeRuns([line], ele);
    expect(runs.map((r) => r.classId)).toEqual(['flat', 'moderate', 'down']);
    expect(runs[1].grade).toBeGreaterThan(5);
    expect(runs[1].length).toBeGreaterThan(450);
    // reversed line: the climb becomes a descent
    const back = slopeRuns([[...line].reverse()], ele);
    expect(back.map((r) => r.classId)).toEqual(['gentle', 'steep_down', 'flat']);
    // runs share their end points, so the drawn line has no gaps
    for (let i = 1; i < runs.length; i++) expect(runs[i].coordinates[0]).toEqual(runs[i - 1].coordinates.at(-1));
  });

  it('ignores short noise and fills missing elevations', () => {
    const noisy = (p: LngLat) => {
      const d = metres(p);
      if (d > 900 && d < 960) return null;
      return 200 + (Math.round(d / 20) % 2) * 0.6; // ±0.6 m DEM noise
    };
    const runs = slopeRuns([line], noisy);
    expect(runs.map((r) => r.classId)).toEqual(['flat']);
    expect(slopeRuns([line], () => null)).toEqual([]);
  });
});
