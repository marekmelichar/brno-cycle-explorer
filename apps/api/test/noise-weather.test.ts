import { describe, expect, it } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import Fastify from 'fastify';
import { FileCache } from '../src/cache/file-cache';
import { NoiseService, insideRow, prepareBand } from '../src/services/noise-service';
import { WeatherService, dailyForecast, parseCompact } from '../src/services/weather-service';
import { registerNoiseRoutes } from '../src/routes/noise';
import { registerWeatherRoutes } from '../src/routes/weather';
import { silentLog } from './mock-arcgis';
import { fakeNoiseFetch } from './mock-noise';

async function noiseService(fetchFn = fakeNoiseFetch) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'bce-noise-'));
  const s = new NoiseService('https://gis.test/noise/0', new FileCache(dir, 'noise'), silentLog, 1000, fetchFn);
  await s.refresh();
  return s;
}

describe('noise service', () => {
  it('classifies points by band, honouring holes', async () => {
    const s = await noiseService();
    expect(s.levelAt([16.605, 49.195])).toBe(70); // inside the loud square
    expect(s.levelAt([16.595, 49.185])).toBe(55); // in the ring
    expect(s.levelAt([16.5, 49.1])).toBeNull(); // outside: below 50 dB
  });

  it('row-bucketed lookup matches a plain even-odd test (random polygon with a hole)', () => {
    // star-shaped outer ring and a hole, in tile units, edges crossing many rows
    const star = Array.from({ length: 41 }, (_, i) => {
      const a = (i / 40) * 2 * Math.PI;
      const r = i % 2 ? 1900 : 900;
      return [2048 + r * Math.cos(a), 2048 + r * Math.sin(a)];
    });
    const hole = Array.from({ length: 13 }, (_, i) => [2048 + 300 * Math.cos((i / 12) * 2 * Math.PI), 2048 + 300 * Math.sin((i / 12) * 2 * Math.PI)]);
    const rings = [star, hole];
    const rows = prepareBand(rings);
    const plain = (x: number, y: number) => {
      let inside = false;
      for (const r of rings)
        for (let i = 0, j = r.length - 1; i < r.length; j = i++)
          if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
      return inside;
    };
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 4096;
    for (let k = 0; k < 5000; k++) {
      const x = rnd();
      const y = rnd();
      expect(insideRow(rows[Math.min(63, Math.floor(y / 64))], x, y)).toBe(plain(x, y));
    }
  });

  it('profiles a route into quiet / loud runs', async () => {
    const s = await noiseService();
    // west → east through the ring and the square: 55 | 70 | 55 | quiet
    const p = s.profile([[[16.585, 49.195], [16.63, 49.195]]])!;
    expect(p.runs.map((r) => r.band)).toEqual(['quiet', 'db55', 'db70', 'db55', 'quiet']);
    expect(p.loudShare).toBeGreaterThan(0.18);
    expect(p.loudShare).toBeLessThan(0.26);
    expect(p.lengthByBand.db70).toBeGreaterThan(650);
  });

  it('serves vector tiles and the profile over HTTP', async () => {
    const noise = await noiseService();
    const app = Fastify();
    registerNoiseRoutes(app, { noise } as never);
    const t = await app.inject('/api/noise/tiles/14/8947/5613.pbf');
    expect(t.statusCode).toBe(200);
    expect(t.headers['content-encoding']).toBe('gzip');
    expect(gunzipSync(t.rawPayload).length).toBeGreaterThan(20);
    expect((await app.inject('/api/noise/tiles/14/0/0.pbf')).statusCode).toBe(204); // empty
    expect((await app.inject('/api/noise/tiles/3/99/0.pbf')).statusCode).toBe(400);
    const p = await app.inject({ method: 'POST', url: '/api/noise/profile', payload: { lines: [[[16.585, 49.195], [16.63, 49.195]]] } });
    expect(p.json().runs.length).toBe(5);
  });

  it('a failed download keeps the data it has', async () => {
    const s = await noiseService();
    const broken = new NoiseService('https://gis.test/noise/0', new FileCache(await mkdtemp(path.join(os.tmpdir(), 'bce-')), 'n'), silentLog, 1000, (async () => new Response('x', { status: 500 })) as never);
    await expect(broken.refresh()).rejects.toThrow('HTTP 500');
    expect(broken.getMeta()).toMatchObject({ ready: false, lastError: { message: expect.stringContaining('500') } });
    expect(s.ready).toBe(true);
  });
});

const now = Date.now();
const iso = (h: number) => new Date(Math.floor(now / 3.6e6) * 3.6e6 + h * 3.6e6).toISOString();
const MET = {
  properties: {
    meta: { updated_at: iso(-1) },
    timeseries: [-3, 0, 1, 2].map((h) => ({
      time: iso(h),
      data: {
        instant: { details: { air_temperature: 10 + h, wind_speed: 4.2, wind_from_direction: 270 } },
        next_1_hours: { summary: { symbol_code: h > 0 ? 'rain' : 'cloudy' }, details: { precipitation_amount: h > 0 ? 0.6 : 0 } },
      },
    })),
  },
};

describe('weather service', () => {
  it('parses MET compact, drops past hours, caches until Expires, sends the required headers', async () => {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const fetchFn = (async (url: string, init: { headers: Record<string, string> }) => {
      calls.push({ url, headers: init.headers });
      return new Response(JSON.stringify(MET), { headers: { expires: new Date(now + 30 * 60_000).toUTCString(), 'last-modified': new Date(now).toUTCString() } });
    }) as never;
    const w = new WeatherService('https://met.test/compact', 'bce-test/1.0', silentLog, 1000, fetchFn);
    const a = await w.get([16.6081, 49.1952]);
    expect(a.location).toEqual([16.6, 49.2]); // snapped grid
    expect(a.hours.map((h) => h.temperature)).toEqual([10, 11, 12]); // -3 h dropped
    expect(a.hours[0]).toMatchObject({ windSpeed: 4.2, windFrom: 270, symbol: 'cloudy' });
    await w.get([16.61, 49.19]); // same grid cell, still fresh: no second request
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://met.test/compact?lat=49.2000&lon=16.6000');
    expect(calls[0].headers['User-Agent']).toBe('bce-test/1.0');
  });

  it('HTTP route validates input and reports upstream failure', async () => {
    const app = Fastify();
    const weather = new WeatherService('https://met.test/compact', 'x', silentLog, 1000, (async () => new Response('', { status: 503 })) as never);
    registerWeatherRoutes(app, { weather } as never);
    expect((await app.inject('/api/weather?lat=999&lon=16')).statusCode).toBe(400);
    expect((await app.inject('/api/weather?lat=49.2&lon=16.6')).statusCode).toBe(502);
  });

  it('sums the days up for a rider: hourly first, six-hour steps later, nights left out', () => {
    // winter: Brno is one hour ahead of UTC
    const instant = (t: number, wind: number) => ({ details: { air_temperature: t, wind_speed: wind } });
    const next = (rain: number, symbol: string) => ({ summary: { symbol_code: symbol }, details: { precipitation_amount: rain } });
    const hour = (time: string, t: number, wind: number, rain: number, symbol: string) => ({ time, data: { instant: instant(t, wind), next_1_hours: next(rain, symbol) } });
    const six = (time: string, t: number, wind: number, rain: number, symbol: string) => ({ time, data: { instant: instant(t, wind), next_6_hours: next(rain, symbol) } });
    const { steps } = parseCompact({ properties: { timeseries: [
      hour('2026-12-26T02:00:00Z', -9, 20, 5, 'snow'), // 3 in the morning
      hour('2026-12-26T08:00:00Z', 1, 3, 0, 'cloudy'),
      hour('2026-12-26T12:00:00Z', 4, 5, 0.2, 'fair_day'),
      hour('2026-12-26T13:00:00Z', 3, 4, 0.1, 'cloudy'),
      hour('2026-12-26T20:00:00Z', -8, 15, 9, 'rain'), // 21:00
      six('2026-12-27T00:00:00Z', -5, 9, 9, 'snow'),
      six('2026-12-27T06:00:00Z', 0, 2, 0.4, 'cloudy'),
      six('2026-12-27T12:00:00Z', 6, 7, 1.1, 'lightrain'),
      six('2026-12-27T18:00:00Z', 2, 3, 8, 'heavyrain'), // 19 to 1: the night
    ] } }, [16.6, 49.2]);
    const days = dailyForecast(steps, Date.parse('2026-12-26T01:00:00Z'));
    // hours only where the forecast has them
    expect(days.map((d) => d.hours?.map((h) => h.time.slice(11, 13)))).toEqual([['08', '12', '13'], undefined]);
    expect(days[0].hours![0]).toEqual({ time: '2026-12-26T08:00:00Z', temperature: 1, windSpeed: 3, windFrom: null, precipitation: 0, symbol: 'cloudy' });
    expect(days.map(({ hours: _h, ...d }) => d)).toEqual([
      { date: '2026-12-26', low: 1, high: 4, wind: 5, precipitation: 0.3, symbol: 'fair_day' },
      { date: '2026-12-27', low: 0, high: 6, wind: 7, precipitation: 1.5, symbol: 'lightrain' },
    ]);
    // hours gone by do not count, and a day that is over is not listed
    expect(dailyForecast(steps, Date.parse('2026-12-26T13:30:00Z'))[0]).toMatchObject({ low: 3, high: 3 });
    expect(dailyForecast(steps, Date.parse('2026-12-26T21:00:00Z')).map((d) => d.date)).toEqual(['2026-12-27']);
  });

  it('parseCompact tolerates missing fields', () => {
    expect(parseCompact({}, [16.6, 49.2]).hours).toEqual([]);
  });
});
