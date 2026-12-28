import { describe, expect, it } from 'vitest';
import { BrouterProvider, applyAssigns, brouterVariants, isPublicBrouter, hintsToTurns, messagesToIntervals, parseBrouterTrack } from '../src/adapters/routing/brouter';
import { TREKKING_PROFILE } from '../src/adapters/routing/brouter-trekking-profile';
import { MultiRoutingProvider } from '../src/adapters/routing/multi';
import { parseEngines } from '../src/config';
import { FallbackRoutingProvider } from '../src/adapters/routing/fallback';
import { RoutingError, type RoutingProvider } from '../src/adapters/routing/types';

const MESSAGES = [
  ['Longitude', 'Latitude', 'Elevation', 'Distance', 'CostPerKm', 'ElevCost', 'TurnCost', 'NodeCost', 'InitialCost', 'WayTags', 'NodeTags', 'Time', 'Energy'],
  ['16601976', '49184394', '200', '110', '3050', '0', '0', '0', '0', 'highway=pedestrian', '', '18', '1874'],
  ['16590000', '49185000', '201', '240', '1000', '0', '0', '0', '0', 'highway=cycleway surface=asphalt', '', '40', '2000'],
];

function track(offset = 0, length = 350) {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { 'track-length': String(length), 'total-time': '60', 'filtered ascend': '3', messages: MESSAGES },
        geometry: { type: 'LineString', coordinates: [[16.6, 49.19 + offset, 200], [16.595, 49.191 + offset, 201], [16.59, 49.192 + offset, 202]] },
      },
    ],
  };
}

describe('BRouter profile handling', () => {
  it('overrides only existing documented parameters', () => {
    const p = applyAssigns(TREKKING_PROFILE, { avoid_unsafe: true, bikerPower: 250 });
    expect(p).toMatch(/^assign\s+avoid_unsafe\s*=\s*true/m);
    expect(p).toMatch(/^assign\s+bikerPower\s*=\s*250/m);
    expect(() => applyAssigns(TREKKING_PROFILE, { no_such_param: 1 })).toThrow(/no parameter/);
  });
  it('every custom variant applies cleanly to the bundled base profile', () => {
    for (const pref of ['max_paths', 'min_roads', 'min_climb', 'shortest'] as const)
      for (const ride of ['leisure', 'urban', 'ebike', 'sport'] as const)
        for (const v of brouterVariants(pref, ride)) if (v.assigns) expect(() => applyAssigns(TREKKING_PROFILE, v.assigns!)).not.toThrow();
  });
});

describe('BRouter built-in profiles', () => {
  it('uses only profiles that the official image has (profiles2 of BRouter 1.7.11)', () => {
    const inImage = ['all', 'car-vario', 'car-vario-nocost', 'dummy', 'fastbike', 'fastbike-verylowtraffic', 'gravel', 'hiking-mountain', 'moped', 'mtb', 'rail', 'river', 'shortest', 'skating', 'softaccess', 'trekking', 'vm-forum-liegerad-schnell', 'vm-forum-velomobil-schnell'];
    for (const pref of ['max_paths', 'min_roads', 'min_climb', 'shortest'] as const)
      for (const v of brouterVariants(pref, 'urban')) if (v.builtin) expect(inImage).toContain(v.builtin);
  });
});

describe('BRouter response parsing', () => {
  it('turns messages into OSM distance intervals', () => {
    expect(messagesToIntervals(MESSAGES)).toEqual([
      { from: 0, to: 110, tags: { highway: 'pedestrian' } },
      { from: 110, to: 350, tags: { highway: 'cycleway', surface: 'asphalt' } },
    ]);
    expect(messagesToIntervals(undefined)).toEqual([]);
    expect(messagesToIntervals([['Longitude']])).toEqual([]);
  });
  it('turns voice hints into turn instructions and leaves out what is no turn', () => {
    const hints = [[0, 2, 0, 5, -90], [1, 2, 0, 12, -102], [4, 1, 0, 155, -2], [6, 3, 0, 98, -7], [9, 6, 0, 807, 47], [12, 13, 2, 60, 80], [14, 14, -3, 60, -80], [16, 18, 0, 9, 20], [18, 16, 0, 9, 0], [20, 15, 0, 9, 180], [29, 5, 0, 9, 90]];
    expect(hintsToTurns(hints, 30)).toEqual([
      { i: 1, kind: 'left' }, { i: 9, kind: 'slight_right' }, { i: 12, kind: 'roundabout', exit: 2 }, { i: 14, kind: 'roundabout', exit: 3 }, { i: 16, kind: 'keep_right' }, { i: 20, kind: 'uturn' },
    ]);
    expect(hintsToTurns(undefined, 30)).toEqual([]);
  });
  it('parses geometry, elevation, length and time', () => {
    const t = parseBrouterTrack(track() as never);
    expect(t.coords).toHaveLength(3);
    expect(t.ele).toEqual([200, 201, 202]);
    expect(t.distance).toBe(350);
    expect(t.duration).toBe(60);
    expect(() => parseBrouterTrack({ features: [] })).toThrow();
  });
});

describe('BrouterProvider', () => {
  function fakeServer(opts: { failFirstCustomRoute?: boolean; routeError?: string } = {}) {
    const calls: string[] = [];
    let uploads = 0;
    let customFailed = false;
    const fetchFn = async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.endsWith('/brouter/profile')) {
        uploads++;
        expect(String(init?.body)).toContain('assign');
        return new Response(JSON.stringify({ profileid: `custom_${1000 + uploads}` }));
      }
      if (opts.routeError) return new Response(opts.routeError, { status: 500 });
      const prof = new URL(url).searchParams.get('profile')!;
      if (opts.failFirstCustomRoute && prof.startsWith('custom_') && !customFailed) {
        customFailed = true;
        return new Response('unknown profile', { status: 500 });
      }
      const alt = Number(new URL(url).searchParams.get('alternativeidx'));
      const n = calls.filter((c) => c.includes('alternativeidx')).length;
      return new Response(JSON.stringify(track(alt * 0.01 + n * 0.001, 350 + n * 50)));
    };
    return { fetchFn, calls, uploads: () => uploads };
  }

  it('uploads the custom profile once, requests alternatives and returns OSM tags', async () => {
    const s = fakeServer();
    const p = new BrouterProvider('https://br.test', 1000, s.fetchFn, 0);
    const r = await p.route({ waypoints: [[16.6, 49.19], [16.59, 49.192]], rideType: 'ebike', preference: 'max_paths' });
    expect(r.provider).toBe('brouter');
    expect(r.candidates.length).toBe(4); // variant 1 + its alternative, variant 2, safety
    expect(r.candidates[0].osm?.[1].tags.highway).toBe('cycleway');
    expect(r.candidates[0].elevation).toEqual([200, 201, 202]);
    expect(s.calls.some((c) => c.includes('profile=safety'))).toBe(false); // not in the official image
    expect(s.uploads()).toBe(3); // three different custom variants; the alternative reuses its profile
  });

  it('re-uploads an expired custom profile once', async () => {
    const s = fakeServer({ failFirstCustomRoute: true });
    const p = new BrouterProvider('https://br.test', 1000, s.fetchFn, 0);
    const r = await p.route({ waypoints: [[16.6, 49.19], [16.59, 49.192]], rideType: 'urban', preference: 'min_roads' });
    expect(r.candidates.length).toBeGreaterThan(0);
    expect(s.uploads()).toBe(3); // two variants + the one uploaded again
  });

  it('reports server errors and never fabricates a route', async () => {
    const p = new BrouterProvider('https://br.test', 1000, fakeServer({ routeError: 'no track found at pass=0' }).fetchFn, 0);
    await expect(p.route({ waypoints: [[16.6, 49.19], [16.59, 49.192]], rideType: 'urban', preference: 'shortest' })).rejects.toMatchObject({
      statusCode: 422,
      message: expect.stringContaining('no track found'),
    });
  });

  it('adds the start again for a round trip', async () => {
    const s = fakeServer();
    const p = new BrouterProvider('https://br.test', 1000, s.fetchFn, 0);
    await p.route({ waypoints: [[16.6, 49.19], [16.59, 49.192]], rideType: 'urban', preference: 'shortest', roundTrip: true });
    expect(s.calls.find((c) => c.includes('lonlats'))).toContain('lonlats=16.600000,49.190000|16.590000,49.192000|16.600000,49.190000');
  });
});

describe('engine selection', () => {
  const fake = (id: string): RoutingProvider => ({
    id,
    available: true,
    description: id,
    attribution: id,
    route: async () => ({ provider: id, attribution: id, candidates: [], warnings: [] }),
  });
  it('dispatches by engine, defaults to the first and rejects unknown engines', async () => {
    const m = new MultiRoutingProvider([fake('brouter'), fake('valhalla')]);
    const base = { waypoints: [[16.6, 49.19], [16.59, 49.192]] as [number, number][], rideType: 'urban' as const, preference: 'shortest' as const };
    expect((await m.route(base)).provider).toBe('brouter');
    expect((await m.route({ ...base, engine: 'valhalla' })).provider).toBe('valhalla');
    await expect(m.route({ ...base, engine: 'osrm' })).rejects.toMatchObject({ statusCode: 400 });
    expect(m.engineInfo.map((e) => e.id)).toEqual(['brouter', 'valhalla']);
  });
  it('parses ROUTING_ENGINES with backwards compatibility', () => {
    expect(parseEngines({})).toEqual(['brouter', 'valhalla']);
    expect(parseEngines({ ROUTING_PROVIDER: 'none' })).toEqual([]);
    expect(parseEngines({ ROUTING_PROVIDER: 'valhalla' })).toEqual(['valhalla']);
    expect(parseEngines({ ROUTING_ENGINES: 'valhalla, brouter,foo,valhalla' })).toEqual(['valhalla', 'brouter']);
  });
});

describe('own BRouter', () => {
  const REQ = { waypoints: [[16.6, 49.19], [16.59, 49.192]] as [number, number][], rideType: 'ebike' as const, preference: 'max_paths' as const };

  /** Answers later for the earlier requests, and names uploads like the real server: by the clock. */
  function ownServer() {
    let running = 0;
    const seen = { most: 0, uploadsAtOnce: 0, uploads: 0, profiles: [] as string[] };
    let uploading = 0;
    let known = new Set<string>();
    const fetchFn = async (url: string) => {
      if (url.endsWith('/brouter/profile')) {
        seen.uploads++;
        seen.uploadsAtOnce = Math.max(seen.uploadsAtOnce, ++uploading);
        await new Promise((r) => setTimeout(r, 5));
        uploading--;
        const id = `custom_${seen.uploads}`;
        known.add(id);
        return new Response(JSON.stringify({ profileid: id }));
      }
      const q = new URL(url).searchParams;
      const profile = q.get('profile')!;
      seen.profiles.push(profile);
      seen.most = Math.max(seen.most, ++running);
      const alt = Number(q.get('alternativeidx'));
      await new Promise((r) => setTimeout(r, 30 - alt * 20));
      running--;
      if (profile.startsWith('custom_') && !known.has(profile)) return new Response('', { status: 500 });
      const n = Number(profile.slice(7)) + alt * 10;
      return new Response(JSON.stringify(track(n * 0.01, 350 + n * 50)));
    };
    return { fetchFn, seen, forget: () => (known = new Set()) };
  }

  it('runs the variants side by side, keeps their order, uploads profiles one by one', async () => {
    const s = ownServer();
    const p = new BrouterProvider('http://own:17777', 1000, s.fetchFn, 1100, true);
    const r = await p.route(REQ);
    expect(r.candidates.map((c) => c.id)).toEqual(['b0-0', 'b0-1', 'b1-0', 'b2-0']);
    expect(s.seen.most).toBeGreaterThan(1);
    expect(s.seen).toMatchObject({ uploads: 3, uploadsAtOnce: 1 });
    await p.route(REQ);
    expect(s.seen.uploads).toBe(3);
    // the container was replaced: every profile is uploaded again, once
    s.forget();
    expect((await p.route(REQ)).candidates).toHaveLength(4);
    expect(s.seen.uploads).toBe(6);
    expect(p.description).not.toContain('own:17777');
  });

  it('knows the public server', () => {
    expect(isPublicBrouter('https://brouter.de')).toBe(true);
    expect(isPublicBrouter('http://cyklo-brouter:17777')).toBe(false);
  });

  const provider = (id: string, route: () => Promise<never> | Promise<{ provider: string; attribution: string; candidates: []; warnings: [] }>) => {
    const p = { id, available: true as const, description: id, attribution: id, calls: 0, route: () => (p.calls++, route()) };
    return p;
  };
  const answer = (id: string) => async () => ({ provider: id, attribution: id, candidates: [] as [], warnings: [] as [] });

  it('asks the backup when the own server is down, and does not try it again right away', async () => {
    const own = provider('own', async () => { throw new RoutingError('fetch failed', 502); });
    const backup = provider('backup', answer('backup'));
    const warnings: string[] = [];
    const f = new FallbackRoutingProvider(own, backup, (r) => warnings.push(r));
    expect((await f.route(REQ)).provider).toBe('backup');
    expect((await f.route(REQ)).provider).toBe('backup');
    expect(own.calls).toBe(1);
    expect(warnings).toEqual(['fetch failed']);
  });

  it('asks the backup for a place without data, but still trusts the own server for others', async () => {
    const s = async () => new Response('datafile E10_N50.rd5 not found\n', { status: 400 });
    const own = new BrouterProvider('http://own:17777', 1000, s, 0, true);
    const backup = provider('backup', answer('backup'));
    const f = new FallbackRoutingProvider(own, backup);
    const builtin = { ...REQ, preference: 'shortest' as const };
    await f.route(builtin);
    await f.route(builtin);
    expect(backup.calls).toBe(2);
  });

  it('no route between the points is an answer: the backup is not asked', async () => {
    const s = async () => new Response('no track found at pass=0', { status: 400 });
    const backup = provider('backup', answer('backup'));
    const f = new FallbackRoutingProvider(new BrouterProvider('http://own:17777', 1000, s, 0, true), backup);
    await expect(f.route({ ...REQ, preference: 'shortest' })).rejects.toMatchObject({ statusCode: 422 });
    expect(backup.calls).toBe(0);
  });
});

it('strict paved mode uses the constrained profile even for shortest, with no unverified fallback', async () => {
  const provider = new BrouterProvider('https://br.test', 1000, async (url, init) => {
    if (url.endsWith('/profile')) {
      expect(String(init?.body)).toContain('if ( not surface=asphalt|paved|concrete|paving_stones|sett|cobblestone|wood|metal ) then 10000 else');
      expect(String(init?.body)).toContain('highway=motorway');
      return Response.json({ profileid: 'custom_456' });
    }
    expect(new URL(url).searchParams.get('profile')).toBe('custom_456');
    return Response.json(track(0, 350));
  }, 0);
  const result = await provider.route({ waypoints: [[16.6,49.19],[16.59,49.192]], rideType: 'ebike', preference: 'shortest', strictPaved: true });
  expect(result.candidates).toHaveLength(0);
});
