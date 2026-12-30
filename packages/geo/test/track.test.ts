import { describe, expect, it } from 'vitest';
import type { LngLat } from '@bce/shared';
import { addFix, buildGpx, destination, joinTracks, simplifyLine, thinLines, trackExposure, trackLines, trackSummary, type Track, type TrackFix } from '../src';

const START: LngLat = [16.6, 49.2];
const east = (d: number) => destination(START, 90, d);
const ride = (fixes: Array<[number, number, number?]>) => {
  const track: Track = [];
  for (const [d, t, accuracy = 8] of fixes) addFix(track, east(d), accuracy, t);
  return track;
};

describe('recorded track', () => {
  it('measures the way and the time without stops', () => {
    const track = ride([[0, 0], [50, 10], [100, 20], [103, 100], [98, 200], [150, 320], [200, 330]]);
    expect(track[0]).toHaveLength(5); // standing at 100 m is one place
    const s = trackSummary(track);
    expect(s.distance).toBeCloseTo(200, 0);
    expect(s).toMatchObject({ moving: 30, elapsed: 330, gaps: 0 });
  });
  it('leaves out bad positions and jumps, and goes on after them', () => {
    const track = ride([[0, 0], [50, 5, 200], [140, 1], [50, 10], [100, 20]]);
    expect(trackSummary(track).distance).toBeCloseTo(100, 0);
  });
  it('does not guess the way ridden with the display off', () => {
    const track = ride([[0, 0], [50, 10], [2000, 400], [2050, 410]]);
    expect(track).toHaveLength(2);
    expect(trackSummary(track)).toMatchObject({ gaps: 1, elapsed: 410, moving: 20 });
    expect(trackSummary(track).distance).toBeCloseTo(100, 0);
    expect(trackLines(ride([[0, 0], [50, 10], [2000, 400]]))).toHaveLength(1); // one position is no line
  });
  it('joins the parts around a reload', () => {
    const before = ride([[0, 0], [50, 10]]);
    expect(joinTracks(before, ride([[90, 20], [130, 30]]))).toEqual([[...before[0], ...ride([[90, 20], [130, 30]])[0]]]);
    expect(joinTracks(before, ride([[900, 200]]))).toHaveLength(2);
    expect(joinTracks(before, [])).toEqual(before);
    expect(joinTracks([], before)).toEqual(before);
    expect(before[0]).toHaveLength(2);
  });
  it('nothing recorded is nothing', () => {
    expect(trackSummary([])).toEqual({ distance: 0, moving: 0, elapsed: 0, gaps: 0 });
  });
  it('the small picture keeps both ends', () => {
    const line = Array.from({ length: 1000 }, (_, i) => east(i * 10));
    const [thin] = thinLines([line], 80);
    expect(thin.length).toBeLessThanOrEqual(81);
    expect([thin[0], thin[thin.length - 1]]).toEqual([line[0], line[999]]);
  });
  it('simplifies a straight way to its ends and keeps the corners', () => {
    const corner = east(500);
    const line = [...Array.from({ length: 50 }, (_, i) => destination(east(i * 10), 0, i % 2)), corner, ...Array.from({ length: 50 }, (_, i) => destination(corner, 0, (i + 1) * 10))];
    expect(simplifyLine(line, 5)).toEqual([line[0], corner, line[line.length - 1]]);
    const loop = [START, east(100), destination(east(100), 0, 100), START];
    expect(simplifyLine(loop, 5)).toEqual(loop);
    expect(simplifyLine([START], 5)).toEqual([START]);
  });
  it('sorts the ridden metres by the routes followed; elsewhere it does not guess', () => {
    const north = (p: LngLat, m: number) => destination(p, 0, m);
    const ways = [{ cls: 'car_free' as const, coordinates: [east(0), east(500)] }, { cls: 'road' as const, coordinates: [east(500), east(1000)] }];
    const ride = (line: LngLat[]) => [line.map((p, i): TrackFix => [p[0], p[1], i * 20])];
    // 10 m beside the plan is the GPS
    const along = trackExposure(ride([0, 100, 200, 300, 400, 500, 600, 700, 800].map((m) => north(east(m), 10))), ways);
    expect(along.car_free).toBeCloseTo(500, -1);
    expect(along.road).toBeCloseTo(300, -1);
    expect(along.unknown).toBe(0);
    // a parallel street, and one across the plan
    expect(trackExposure(ride([0, 100, 200].map((m) => north(east(m), 60))), ways)).toMatchObject({ car_free: 0, road: 0 });
    expect(trackExposure(ride([-100, 0, 100].map((m) => north(east(250), m))), ways)).toMatchObject({ car_free: 0, road: 0 });
    const none = ride([east(0), east(100)]);
    expect(trackExposure(none, []).unknown).toBeCloseTo(trackSummary(none).distance, 6);
    expect(trackExposure([], ways).unknown).toBe(0);
  });
  it('GPX carries the times, and is as before without them', () => {
    const xml = buildGpx({ name: 'x', segments: [[{ lon: 16.6, lat: 49.2, time: '2026-12-29T10:00:00.000Z' }, { lon: 16.7, lat: 49.2, ele: 210 }, { lon: 16.8, lat: 49.2 }]] });
    expect(xml).toContain('<trkpt lat="49.2000000" lon="16.6000000"><time>2026-12-29T10:00:00.000Z</time></trkpt>');
    expect(xml).toContain('lon="16.7000000"><ele>210.0</ele></trkpt>');
    expect(xml).toContain('lon="16.8000000"/>');
  });
});
