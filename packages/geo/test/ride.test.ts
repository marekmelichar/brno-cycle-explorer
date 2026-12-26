import { describe, expect, it } from 'vitest';
import type { LngLat } from '@bce/shared';
import { bearingOnRoute, destination, gradeAt, indexAt, keyClimb, nearestOnRoute, pickStops, positionOnRoute, rideLeft, routePasses, samplePoints, smoothElevations, steepRuns, withRouteElevations, type StopPlace } from '../src';

const START: LngLat = [16.6, 49.2];
/** Position d metres east of the start, off metres north of the route. */
const at = (d: number, off = 0): LngLat => destination(destination(START, 90, d), 0, off);
const line = (km: number, step = 100): LngLat[] => Array.from({ length: (km * 1000) / step + 1 }, (_, i) => at(i * step));
const place = (id: string, d: number, p: Partial<StopPlace> = {}): StopPlace => ({ id, type: 'restaurant', group: 'food', name: id, position: at(d, 20), ...p });

describe('samplePoints', () => {
  it('spaces points evenly and keeps the length; a gap between segments has none', () => {
    const pts = samplePoints([line(1), line(1).map(([x, y]) => [x + 0.1, y] as LngLat)], 50);
    expect(pts).toHaveLength(41);
    expect(pts[40].d).toBeCloseTo(2000, -1);
    expect(pts[1].d).toBeCloseTo(50, 0);
    expect(samplePoints([line(10)], 5, 100)).toHaveLength(100);
    expect(samplePoints([], 50)).toEqual([]);
    expect(samplePoints([[START, START]], 50)).toEqual([]);
  });
});

describe('heights', () => {
  const l = [line(2)];
  const pts = samplePoints(l, 50);
  it('reads heights per vertex and evenly spaced ones', () => {
    const perVertex = withRouteElevations(pts, l, l[0].map((_, i) => 200 + i))!;
    expect(perVertex[indexAt(pts, 1000)].e).toBeCloseTo(210, 1);
    const even = withRouteElevations(pts, l, [200, 210, 220])!;
    expect(even[indexAt(pts, 500)].e).toBeCloseTo(205, 1);
  });
  it('refuses missing or patchy heights', () => {
    expect(withRouteElevations(pts, l, null)).toBeNull();
    expect(withRouteElevations(pts, l, l[0].map((_, i) => (i % 2 ? null : 200)))).toBeNull();
  });
  it('smooths a single spike', () => {
    const e = pts.map((x, i) => ({ ...x, e: i === 20 ? 260 : 200 }));
    expect(smoothElevations(e)[20].e).toBeCloseTo(220, 5);
  });
});

describe('climbs', () => {
  const l = [line(5)];
  // flat, then 50 m up between 2 and 2.5 km, then down again
  const h = (d: number) => (d < 2000 ? 200 : d < 2500 ? 200 + (d - 2000) / 10 : Math.max(200, 250 - (d - 2500) / 20));
  const pts = samplePoints(l, 25).map((x) => ({ ...x, e: h(x.d) }));
  it('finds the hardest 500 m and the gradient at a point', () => {
    const k = keyClimb(pts)!;
    expect(k.from).toBeCloseTo(2000, -2);
    expect(k.to - k.from).toBeCloseTo(500, -2);
    expect(k.grade).toBeCloseTo(10, 0);
    expect(gradeAt(pts, indexAt(pts, 2250))).toBeCloseTo(10, 0);
    expect(gradeAt(pts, indexAt(pts, 3000))).toBeCloseTo(-5, 0);
  });
  it('has none on a flat, descending, short or unmeasured ride', () => {
    expect(keyClimb(pts.map((x) => ({ ...x, e: 200 })))).toBeNull();
    expect(keyClimb(pts.map((x) => ({ ...x, e: 500 - x.d / 10 })))).toBeNull();
    expect(keyClimb(pts.slice(80, 90))).toBeNull();
    expect(keyClimb(pts.map((x) => ({ ...x, e: null })))).toBeNull();
    expect(gradeAt(pts.map((x) => ({ ...x, e: null })), 5)).toBeNull();
  });
});

describe('stops along the route', () => {
  const there = line(10);
  const out = samplePoints([there], 25);
  const back = samplePoints([[...there, ...[...there].reverse().slice(1)]], 25);
  it('reports every ride past a place', () => {
    expect(routePasses(out, at(3000, 40), 60).map((x) => Math.round(x.d / 100))).toEqual([30]);
    expect(routePasses(out, at(3000, 40), 60)[0].off).toBeCloseTo(40, 0);
    expect(routePasses(out, at(3000, 90), 60)).toEqual([]);
    expect(routePasses(back, at(3000, 10), 60).map((x) => Math.round(x.d / 100))).toEqual([30, 170]);
    expect(nearestOnRoute(out, at(7000, 400))).toBeCloseTo(7000, -2);
  });
  it('joins neighbours, prefers food with water and names the later pass', () => {
    const stops = pickStops(back, [place('Lone', 5000), place('Inn', 8000), place('tap', 8030, { type: 'water', group: 'water', name: undefined })], { max: 1 });
    expect(stops).toHaveLength(1);
    expect(stops[0].main.id).toBe('Inn');
    expect(stops[0].places.map((p) => p.id)).toEqual(['Inn', 'tap']);
    expect(Math.round(stops[0].again[0] / 100)).toBe(120);
  });
  it('keeps a pub-filled street from taking the whole list', () => {
    const street = Array.from({ length: 80 }, (_, i) => place(`pub${i}`, 200 + i * 20));
    const stops = pickStops(out, [...street, place('Far', 9000)], { max: 4 });
    expect(stops.at(-1)!.main.id).toBe('Far');
    expect(stops.length).toBeLessThanOrEqual(3);
    expect(stops[0].d).toBeGreaterThanOrEqual(1000);
    for (let i = 1; i < stops.length; i++) expect(stops[i].d - stops[i - 1].d).toBeGreaterThanOrEqual(500);
    expect(pickStops([], street)).toEqual([]);
  });
});

describe('position during a ride', () => {
  const there = line(2);
  const back = samplePoints([[...there, ...[...there].reverse().slice(1)]], 25);
  it('finds the place on the line and says when it is too far', () => {
    const pts = samplePoints([there], 25);
    const p = positionOnRoute(pts, at(700, 12), 650, 50)!;
    expect(p.d).toBeCloseTo(700, -1);
    expect(p.off).toBeCloseTo(12, 0);
    expect(positionOnRoute(pts, at(700, 80), 650, 50)).toBeNull();
  });
  it('there and back: keeps the right pass, also around the turning point', () => {
    let d: number | null = null;
    // GPS noise across the road; the far end is at 2000 m, the return at 2000–4000 m
    for (let m = 0; m <= 4000; m += 20) {
      const x = m <= 2000 ? m : 4000 - m;
      d = positionOnRoute(back, at(x, (m / 20) % 2 ? 8 : -8), d, 50)!.d;
      expect(Math.abs(d - m)).toBeLessThan(25);
    }
  });
  it('a loop starts at its beginning and ends at its end', () => {
    expect(positionOnRoute(back, at(0, 5), null, 50)!.d).toBeLessThan(10);
    expect(positionOnRoute(back, at(0, 5), 3960, 50)!.d).toBeGreaterThan(3990);
  });
  it('catches up after a long gap without signal', () => {
    expect(positionOnRoute(samplePoints([line(5)], 25), at(4200), 300, 50)!.d).toBeCloseTo(4200, -1);
  });
  it('what is left: length, climbing, direction', () => {
    const hill = samplePoints([line(2)], 50).map((x) => ({ ...x, e: x.d <= 1000 ? 200 + x.d / 20 : 250 }));
    expect(rideLeft(hill, 0)).toEqual({ share: 1, gain: expect.closeTo(50, 0) });
    expect(rideLeft(hill, 500).gain).toBeCloseTo(25, 0);
    expect(rideLeft(hill, 1500)).toEqual({ share: expect.closeTo(0.25, 2), gain: 0 });
    expect(rideLeft(hill, 2000).share).toBe(0);
    expect(rideLeft(samplePoints([line(2)], 50), 0).gain).toBeNull();
    expect(bearingOnRoute(back, 500)).toBeCloseTo(90, 0);
    expect(bearingOnRoute(back, 3000)).toBeCloseTo(270, 0);
    expect(bearingOnRoute(back, 4000)).toBeCloseTo(270, 0);
  });
});

describe('steep climbs', () => {
  // flat 1 km, 8 % for 300 m, flat, 8 % down, flat, a 50 m bump
  const height = (d: number) => {
    if (d < 1000) return 200;
    if (d < 1300) return 200 + (d - 1000) * 0.08;
    if (d < 2000) return 224;
    if (d < 2300) return 224 - (d - 2000) * 0.08;
    return d >= 3000 && d <= 3050 ? 200 + (d - 3000) * 0.08 : 200;
  };
  const pts = Array.from({ length: 161 }, (_, i) => ({ p: [16.6 + i * 0.0003, 49.2] as [number, number], d: i * 25, e: height(i * 25) }));

  it('finds what goes up, not down, and leaves out bumps', () => {
    const runs = steepRuns(pts);
    expect(runs).toHaveLength(1);
    expect(runs[0].from).toBeGreaterThanOrEqual(975);
    expect(runs[0].to).toBeLessThanOrEqual(1325);
    expect(runs[0].to - runs[0].from).toBeGreaterThan(200);
  });
  it('is empty without heights', () => {
    expect(steepRuns(pts.map((x) => ({ ...x, e: null })))).toEqual([]);
    expect(steepRuns([])).toEqual([]);
  });
});
