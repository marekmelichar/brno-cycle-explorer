import { describe, expect, it } from 'vitest';
import { pavedOnly } from '@bce/geo';
import { conditions, meetsLimit, surprise } from '../src/features/map/urbanChoice';
import { urbanSpots } from '../src/features/map/urbanSpots';
import { planHour } from '../src/features/map/urbanLoop';
import type { LngLat, RouteCandidate, WeatherStep } from '@bce/shared';

const home: LngLat = [16.64, 49.215];
const prefs = { custom: [], favourites: [], visited: [], recent: [] };
const segment = (from: number, to: number, surface = 'asphalt') => ({ from, to, tags: { surface } });
const good: RouteCandidate = { id: 'a', variant: 'a', distance: 4000, duration: 720, provider: 'brouter',
  coordinates: [home, urbanSpots[1].position, home], elevation: null, elevationInterval: null, osm: [segment(0, 4000)] };
const signal = new AbortController().signal;
const plan = (c: RouteCandidate, budget: number) => planHour(home, [urbanSpots[1]], async () => ({
  provider: 'brouter', candidates: [c], warnings: [], attribution: '',
}), signal, budget, true);

describe('strict transfers', () => {
  it.each(['asphalt', 'concrete', 'concrete:plates', 'sett', 'cobblestone', 'unhewn_cobblestone',
    'paving_stones', 'metal', 'wood', 'bricks', 'paved', 'concrete;asphalt'])('allows %s on a mixed solid loop', surface => {
    expect(pavedOnly({ distance: 4000, osm: [segment(0,2000), segment(2000,4000,surface)] })).toBe(true);
  });
  it.each(['compacted', 'earth', 'fine_gravel', 'gravel', '', 'asphalt;gravel', 'ground', 'unpaved'])('rejects %s even on a short return segment', surface => {
    expect(pavedOnly({ distance: 4000, osm: [segment(0,3999), segment(3999,4000,surface)] })).toBe(false);
  });
  it('rejects missing coverage and invalid geometry near the destination', async () => {
    for (const osm of [null, [], [segment(0,3999)], [segment(0,30),segment(31,4000)], [segment(0,4001)]]) {
      expect(await plan({ ...good, osm }, 120)).toBeNull();
    }
    expect(await plan({ ...good, coordinates: [home, home] }, 60)).toBeNull();
  });
  it.each([30,60,90,120])('budgets exactly %i min including the buffer', async minutes => {
    const p = await plan(good, minutes);
    expect(p!.riding + p!.pauses[0] + 5).toBe(minutes);
    expect(p!.strict).toBe(true);
  });
});

describe('surprise', () => {
  const now = Date.parse('2026-12-29T11:00:00Z');
  const hour: WeatherStep = { time: new Date(now).toISOString(), temperature: 7, precipitation: 0, symbol: null, windSpeed: 3, windFrom: null };
  it('uses the entire ride window and does not infer a dry forecast', () => {
    expect(conditions([hour], now, 60)).toBe('dry');
    expect(conditions([hour], now, 90)).toBe('unknown');
    expect(conditions([{...hour, precipitation: 0.1}], now, 60)).toBe('wet');
    expect(conditions([hour, {...hour, time: new Date(now+3600000).toISOString(), temperature: 0}], now, 90)).toBe('unsafe');
  });
  it('avoids wet dirt, wood, approximate pins and hazardous weather', () => {
    const pool = urbanSpots.filter(s => s.surface === 'earth' || s.surface === 'wood');
    expect(surprise(pool,home,120,'wet',prefs,[])).toEqual([]);
    expect(surprise(urbanSpots,home,120,'unsafe',prefs,[])).toEqual([]);
    expect(surprise(urbanSpots.filter(s=>s.approximate),home,60,'dry',prefs,[])).toEqual([]);
  });
  it('respects the high end of each rating and excludes unknowns when limited', () => {
    expect(meetsLimit(urbanSpots[0],2)).toBe(false);
    expect(meetsLimit(urbanSpots[1],2)).toBe(true);
    expect(meetsLimit(urbanSpots.find(s=>!s.difficulty)!,5)).toBe(false);
  });
  it('rotates available spots between suggestions', () => {
    const pool = [urbanSpots[1],urbanSpots[3]];
    const last = surprise(pool,home,30,'dry',prefs,[],()=>0.5);
    expect(surprise(pool,home,30,'dry',prefs,[last[0].name],()=>0.5)[0]).not.toBe(last[0]);
  });
});
