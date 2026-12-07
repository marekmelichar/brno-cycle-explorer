import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { TrafficService, filterAlerts, filterJams, type RawAlert, type RawJam } from '../src/services/traffic-service';
import { registerTrafficRoutes } from '../src/routes/traffic';
import { silentLog } from './mock-arcgis';

const now = Date.now();
const path = (x: number) => [[16.6 + x, 49.19], [16.601 + x, 49.191]];
const jam = (o: Partial<RawJam['attributes']>, x = 0): RawJam => ({
  attributes: { uuid: `j${x}`, level: 3, speedKMH: 9.4, delay: 150, length: 300, street: 'Husova', roadType: '2', pubMillis: now, ...o },
  geometry: { paths: [path(x)] },
});
const alert = (o: Partial<RawAlert['attributes']>, x = 0): RawAlert => ({
  attributes: { uuid: `a${x}`, type: 'ACCIDENT', subtype: '', street: 'Úvoz', reliability: 6, pubMillis: now, ...o },
  geometry: { x: 16.6 + x, y: 49.19 },
});
const noSkips = () => ({ local: 0, noDelay: 0, offRoad: 0, duplicate: 0 });

describe('traffic filters', () => {
  it('keeps real hold-ups and drops implausible jams', () => {
    const skipped = noSkips();
    const out = filterJams(
      [
        jam({}, 0), // main street, 2.5 min delay: kept
        jam({ roadType: '1', delay: 40, level: 2 }, 0.01), // local street, small delay: dropped
        jam({ roadType: '1', delay: 200, level: 4 }, 0.02), // local street, real queue: kept
        jam({ roadType: '20' }, 0.03), // parking lot: dropped
        jam({ delay: 20, level: 2 }, 0.04), // no real delay: dropped
        jam({ roadType: '1', delay: -1, level: 5 }, 0.05), // standing/closed even on a local street: kept
        jam({ length: 30 }, 0.06), // too short: dropped
      ],
      skipped,
    );
    expect(out.map((j) => j.id)).toEqual(['j0', 'j0.02', 'j0.05']);
    expect(out[0]).toMatchObject({ level: 3, speed: 9, delay: 150, length: 300, street: 'Husova' });
    expect(out[2]).toMatchObject({ level: 5, delay: null });
    expect(out[0].coordinates[0]).toEqual([16.6, 49.19]);
    expect(skipped).toEqual({ local: 1, noDelay: 2, offRoad: 1, duplicate: 0 });
  });

  it('counts the same jam reported twice once (the newest)', () => {
    const skipped = noSkips();
    const out = filterJams([jam({ uuid: 'old', pubMillis: now - 600_000 }), jam({ uuid: 'new' })], skipped);
    expect(out.map((j) => j.id)).toEqual(['new']);
    expect(skipped.duplicate).toBe(1);
  });

  it('keeps accidents, closures and on-road hazards only', () => {
    const skipped = noSkips();
    const out = filterAlerts(
      [
        alert({}, 0),
        alert({ type: 'ROAD_CLOSED' }, 0.01),
        alert({ type: 'HAZARD', subtype: 'HAZARD_ON_ROAD_OBJECT', reliability: 7 }, 0.02),
        alert({ type: 'HAZARD', subtype: 'HAZARD_ON_ROAD_OBJECT', reliability: 5 }, 0.03), // unreliable
        alert({ type: 'HAZARD', subtype: 'HAZARD_ON_SHOULDER_CAR_STOPPED', reliability: 10 }, 0.04),
        alert({ type: 'HAZARD', subtype: 'HAZARD_WEATHER_FOG', reliability: 10 }, 0.05),
        alert({ type: 'JAM' }, 0.06),
        alert({ uuid: 'dup', pubMillis: now - 60_000 }, 0.0001), // same accident ~7 m away, older
      ],
      skipped,
    );
    expect(out.map((i) => [i.id, i.kind])).toEqual([
      ['a0', 'accident'],
      ['a0.01', 'closure'],
      ['a0.02', 'hazard'],
    ]);
    expect(skipped.duplicate).toBe(1);
  });
});

describe('traffic service', () => {
  it('fetches both feeds once per interval, serves stale data on failure, over HTTP', async () => {
    const urls: string[] = [];
    let fail = false;
    const fetchFn = (async (url: string) => {
      urls.push(url);
      if (fail) return new Response('x', { status: 503 });
      const features = url.includes('/jams/') ? [jam({})] : [alert({})];
      return new Response(JSON.stringify({ features }));
    }) as never;
    const traffic = new TrafficService('https://gis.test/jams/0', 'https://gis.test/alerts/0', 0, silentLog, 1000, fetchFn);
    const app = Fastify();
    registerTrafficRoutes(app, { traffic } as never);

    const r = await app.inject('/api/traffic');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ jams: [{ id: 'j0' }], incidents: [{ kind: 'accident' }], attribution: expect.stringContaining('CC BY 4.0') });
    expect(urls).toHaveLength(2);
    const q = new URL(urls.find((u) => u.includes('/jams/'))!).searchParams;
    expect(q.get('outSR')).toBe('4326');
    expect(q.get('where')).toMatch(/^pubMillis > \d+$/);

    fail = true; // refresh interval 0: every call refetches; a failure falls back to the last data
    expect((await app.inject('/api/traffic')).json().jams).toHaveLength(1);
  });

  it('does not refetch within the refresh interval', async () => {
    let calls = 0;
    const fetchFn = (async () => (calls++, new Response(JSON.stringify({ features: [] })))) as never;
    const t = new TrafficService('https://gis.test/jams/0', '', 60_000, silentLog, 1000, fetchFn);
    await t.get();
    await t.get();
    expect(calls).toBe(1); // alerts URL empty: jams only
  });

  it('reports a failure without data and "not configured" when off', async () => {
    const app = Fastify();
    const broken = new TrafficService('https://gis.test/jams/0', '', 0, silentLog, 1000, (async () => new Response('x', { status: 500 })) as never);
    registerTrafficRoutes(app, { traffic: broken } as never);
    expect((await app.inject('/api/traffic')).statusCode).toBe(502);
    const off = Fastify();
    registerTrafficRoutes(off, { traffic: new TrafficService('', '', 0, silentLog) } as never);
    expect((await off.inject('/api/traffic')).statusCode).toBe(404);
  });
});
