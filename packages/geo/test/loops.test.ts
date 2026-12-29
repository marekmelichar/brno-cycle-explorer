import { describe, expect, it } from 'vitest';
import { destination, haversine } from '../src/distance';
import { cheapestInsert, insertPlaces, LOOP_LINE_FACTOR, LOOP_ROAD_FACTOR, loopRadius, loopThrough, loopWaypoints, radiusThrough, rescaleRadius, straightLength } from '../src/loops';

const START: [number, number] = [16.6428, 49.2104];

describe('loop geometry', () => {
  it('destination() goes the requested distance and direction', () => {
    const north = destination(START, 0, 1000);
    expect(haversine(START, north)).toBeCloseTo(1000, 0);
    expect(north[0]).toBeCloseTo(START[0], 6);
    expect(north[1]).toBeGreaterThan(START[1]);
    const east = destination(START, 90, 2500);
    expect(haversine(START, east)).toBeCloseTo(2500, 0);
    expect(east[0]).toBeGreaterThan(START[0]);
  });

  it('helper points lie on a ring through the start, heading out in the chosen direction', () => {
    const r = 2000;
    const pts = loopWaypoints(START, 90, r);
    expect(pts).toHaveLength(3);
    const centre = destination(START, 90, r);
    for (const p of pts) expect(haversine(centre, p)).toBeCloseTo(r, -1);
    // the point opposite the start is ~2r east of it
    expect(haversine(START, pts[1])).toBeCloseTo(2 * r, -1);
    expect(pts[1][0]).toBeGreaterThan(START[0]);
    // ideal polygon length ≈ 4·r·√2 (square inscribed in the ring)
    const poly = [START, ...pts, START];
    let len = 0;
    for (let i = 1; i < poly.length; i++) len += haversine(poly[i - 1], poly[i]);
    expect(len / (4 * r * Math.SQRT2)).toBeCloseTo(1, 2);
  });

  it('radius scales with the target and rescaling is clamped', () => {
    expect(loopRadius(30000)).toBeCloseTo(30000 / (2 * Math.PI * LOOP_ROAD_FACTOR), 6);
    expect(rescaleRadius(1000, 30000, 36000)).toBeCloseTo(833.33, 1);
    expect(rescaleRadius(1000, 30000, 1000)).toBe(2000); // clamped ×2
    expect(rescaleRadius(1000, 30000, 300000)).toBe(500); // clamped ×0.5
  });
});

describe('places on the way', () => {
  const at = (bearing: number, d: number) => destination(START, bearing, d);
  it('puts a place where it adds the least, and after a lone start', () => {
    const path = [START, at(90, 1000), at(90, 2000)];
    expect(cheapestInsert(path, at(90, 1500))).toMatchObject({ index: 2 });
    expect(cheapestInsert(path, at(90, 1500)).extra).toBeLessThan(1);
    expect(cheapestInsert([START], at(0, 700)).index).toBe(1);
    expect(cheapestInsert([START], at(0, 700)).extra).toBeCloseTo(700, 0);
  });

  it('keeps the ends and every place, in an order without zigzags', () => {
    const [a, b, c] = [at(90, 500), at(90, 1000), at(90, 1500)];
    expect(insertPlaces([START, at(90, 2000)], [c, a, b])).toEqual([START, a, b, c, at(90, 2000)]);
  });

  it('widens the loop just enough for the wanted length', () => {
    const place = at(45, 3000);
    const r = radiusThrough(START, [place], 180, 25000);
    const loop = loopThrough(START, [place], 180, r);
    expect(loop).toContain(place);
    expect(straightLength(loop) * LOOP_LINE_FACTOR).toBeCloseTo(25000, -2);
    // without places it is the ordinary ring; with places that fill the length there is none
    expect(radiusThrough(START, [], 0, 25000) / loopRadius(25000)).toBeCloseTo(1, 1);
    expect(radiusThrough(START, [at(0, 12000)], 0, 25000)).toBe(0);
  });
});
