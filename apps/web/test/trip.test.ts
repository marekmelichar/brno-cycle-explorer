import Pbf from 'pbf';
import { describe, expect, it, vi } from 'vitest';
import { samplePoints } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { shortName } from '../src/services/places';
import { openingHoursText, readTile, runsFromOsm, runsFromPoints, surfaceAt, surfaceLengths } from '../src/services/tripTiles';

const mem = new Map<string, string>();
const localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) };
vi.stubGlobal('localStorage', localStorage);
vi.stubGlobal('window', { localStorage });
const { useAppStore: store } = await import('../src/store/useAppStore');

// ---------- a minimal vector tile: type 1 = point, 2 = line, coordinates in 0–4096 ----------
type Feature = { type: 1 | 2; at: Array<[number, number]>; props: Record<string, string> };
const zig = (n: number) => (n << 1) ^ (n >> 31);
function encodeTile(layers: Record<string, Feature[]>): Uint8Array {
  const pbf = new Pbf();
  for (const [name, features] of Object.entries(layers))
    pbf.writeMessage(3, (_: null, l) => {
      const keys: string[] = [];
      const values: string[] = [];
      const id = (list: string[], v: string) => (list.includes(v) ? list.indexOf(v) : list.push(v) - 1);
      l.writeVarintField(15, 2);
      l.writeStringField(1, name);
      for (const f of features)
        l.writeMessage(2, (_n: null, o) => {
          o.writePackedVarint(2, Object.entries(f.props).flatMap(([k, v]) => [id(keys, k), id(values, v)]));
          o.writeVarintField(3, f.type);
          const rel = f.at.map(([x, y], i) => [x - (f.at[i - 1]?.[0] ?? 0), y - (f.at[i - 1]?.[1] ?? 0)]);
          const cmds = [(1 << 3) | 1, zig(rel[0][0]), zig(rel[0][1])];
          if (rel.length > 1) cmds.push(((rel.length - 1) << 3) | 2, ...rel.slice(1).flat().map(zig));
          o.writePackedVarint(4, cmds);
        }, null);
      for (const k of keys) l.writeStringField(3, k);
      for (const v of values) l.writeMessage(4, (_v: null, o) => o.writeStringField(1, v), null);
      l.writeVarintField(5, 4096);
    }, null);
  return pbf.finish();
}

const [Z, X, Y] = [14, 8947, 5620];
const toLngLat = (px: number, py: number): LngLat => {
  const n = 2 ** Z;
  return [((X + px / 4096) / n) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * (Y + py / 4096)) / n))) * 180) / Math.PI];
};

describe('tiles along a ride', () => {
  // the ride goes straight across the middle of the tile (≈ 1.6 km)
  const points = samplePoints([[toLngLat(0, 2048), toLngLat(4095, 2048)]], 100);
  const tile = encodeTile({
    cycle_ways: [
      { type: 2, at: [[0, 2050], [2048, 2050]], props: { class: 'paved', surface: 'asphalt' } },
      { type: 2, at: [[0, 2070], [2048, 2070]], props: { class: 'rough', surface: 'grass' } }, // parallel path, 9 m away
      { type: 2, at: [[2048, 2150], [4096, 2150]], props: { class: 'gravel', surface: 'gravel' } }, // 40 m away: another way
    ],
    cycle_routes: [{ type: 2, at: [[0, 2060], [4096, 2060]], props: { ref: 'EV9;5' } }],
    cycle_poi: [
      { type: 1, at: [[1000, 2100]], props: { type: 'pub', name: 'U Mlýna', osm: 'node/1' } },
      { type: 1, at: [[1000, 2100]], props: { type: 'parking', osm: 'node/2' } },
    ],
  });
  const r = readTile(tile, Z, X, Y, points);

  it('takes the nearest way and never one that is too far', () => {
    expect(r.ways[1]).toEqual({ cls: 'paved', surface: 'asphalt' });
    expect(r.ways.at(-2)).toEqual({ cls: 'unknown', surface: null });
  });
  it('reads route numbers and stops, without parking', () => {
    expect(r.refs.every((x) => x.join() === 'EV9,5')).toBe(true);
    expect(r.places.map((p) => p.name)).toEqual(['U Mlýna']);
    expect(r.places[0]).toMatchObject({ id: 'node/1', group: 'food' });
    expect(r.places[0].position[0]).toBeCloseTo(toLngLat(1000, 2100)[0], 6);
  });
  it('joins points into runs over the whole length', () => {
    const runs = runsFromPoints(points, r.ways);
    const total = points.at(-1)!.d;
    expect(runs).toHaveLength(2);
    expect(runs[0].from).toBe(0);
    expect(runs[1].to).toBe(total);
    const len = surfaceLengths(runs);
    expect(len.paved + len.unknown).toBeCloseTo(total, 6);
    expect(surfaceAt(runs, 100)?.surface).toBe('asphalt');
  });
});

describe('route screen', () => {
  it('scales the router tags to the measured length; no tag stays unknown', () => {
    const runs = runsFromOsm([{ from: 0, to: 500, tags: { surface: 'asphalt' } }, { from: 500, to: 1000, tags: { highway: 'track' } }], 1100, 1000);
    expect(runs.map((x) => [Math.round(x.from), Math.round(x.to), x.cls])).toEqual([[0, 550, 'paved'], [550, 1100, 'unknown']]);
  });
  it('translates only the day names of opening hours', () => {
    expect(openingHoursText('Mo-Fr 09:00-19:00;Sa,Su 10:00-18:00;PH off', 'cs')).toBe('Po–Pá 09:00–19:00; So, Ne 10:00–18:00; svátky zavřeno');
    expect(openingHoursText('Mo-Fr 09:00-19:00', 'en')).toBe('Mo–Fr 09:00–19:00');
    expect(openingHoursText('24/7', 'cs')).toBe('24/7');
  });
  it('names a point by a name, not by a road number', () => {
    expect(shortName('37937, Blansko')).toBe('Blansko');
    expect(shortName('Údolní 53, Brno')).toBe('Údolní 53');
    expect(shortName('374')).toBe('374');
  });
  it('closes when the panel changes or the route is cleared, and starts without a chosen place', () => {
    const route = { kind: 'calculated' as const, name: 'x', lines: [[[16.6, 49.2], [16.61, 49.2]] as LngLat[]], elevations: null };
    store.setState({ activeRoute: route, tripAt: 500 });
    store.getState().openTrip();
    expect(store.getState()).toMatchObject({ tripOpen: true, tripAt: null });
    store.getState().setTab('planner');
    expect(store.getState().tripOpen).toBe(false);
    store.getState().openTrip();
    store.getState().clearPlanner();
    expect(store.getState()).toMatchObject({ tripOpen: false, activeRoute: null });
  });
});
