import type { LngLat, WeatherDay, WeatherResponse, WeatherStep } from '@bce/shared';
import type { Logger } from './infrastructure-service';

export const WEATHER_ATTRIBUTION = 'Počasí: <a href="https://api.met.no/" target="_blank" rel="noreferrer">MET Norway</a> (CC BY 4.0)';

interface MetCompact {
  properties?: {
    meta?: { updated_at?: string };
    timeseries?: Array<{
      time: string;
      data: {
        instant: { details: { air_temperature?: number; wind_speed?: number; wind_from_direction?: number } };
        next_1_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
        /** Beyond two and a half days the forecast comes in steps of six hours. */
        next_6_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
      };
    }>;
  };
}

/** A step of the whole forecast and how many hours its rain and symbol are for. */
interface ForecastStep extends WeatherStep {
  span: 0 | 1 | 6;
}
type Forecast = WeatherResponse & { steps: ForecastStep[] };

interface Entry {
  value: Forecast;
  expires: number;
  lastModified: string | null;
}

/** Locations are snapped to a ~0.05° grid (≈ 4–5 km): one request serves everyone nearby. */
const GRID = 0.05;
const MAX_ENTRIES = 200;
const MIN_TTL_MS = 10 * 60_000;

/**
 * Hourly weather for the next 24 hours and an outlook by days from MET Norway (free, CC BY 4.0, commercial use allowed).
 * Their terms: identify the app in the User-Agent, at most 4 decimals in coordinates, respect
 * Expires and use If-Modified-Since. Responses are cached until they expire.
 */
export class WeatherService {
  private readonly cache = new Map<string, Entry>();
  private readonly pending = new Map<string, Promise<Forecast>>();

  constructor(
    private readonly url: string,
    private readonly userAgent: string,
    private readonly log: Logger,
    private readonly timeoutMs = 15_000,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  get available() {
    return !!this.url;
  }

  static snap([lon, lat]: LngLat): LngLat {
    const s = (v: number) => Number((Math.round(v / GRID) * GRID).toFixed(2));
    return [s(lon), s(lat)];
  }

  async get(p: LngLat): Promise<WeatherResponse> {
    const loc = WeatherService.snap(p);
    const key = loc.join(',');
    const hit = this.cache.get(key);
    if (hit && hit.expires > Date.now()) return trimPast(hit.value);
    if (!this.pending.has(key)) {
      this.pending.set(
        key,
        this.fetch(loc, hit).finally(() => this.pending.delete(key)),
      );
    }
    return trimPast(await this.pending.get(key)!);
  }

  private async fetch(loc: LngLat, prev: Entry | undefined): Promise<Forecast> {
    const key = loc.join(',');
    const headers: Record<string, string> = { 'User-Agent': this.userAgent, Accept: 'application/json' };
    if (prev?.lastModified) headers['If-Modified-Since'] = prev.lastModified;
    try {
      const res = await this.fetchFn(`${this.url}?lat=${loc[1].toFixed(4)}&lon=${loc[0].toFixed(4)}`, { headers, signal: AbortSignal.timeout(this.timeoutMs) });
      const expires = Math.max(Date.parse(res.headers.get('expires') ?? '') || 0, Date.now() + MIN_TTL_MS);
      if (res.status === 304 && prev) {
        prev.expires = expires;
        return prev.value;
      }
      if (!res.ok) throw new Error(`MET Norway: HTTP ${res.status}`);
      const value = parseCompact((await res.json()) as MetCompact, loc);
      this.cache.set(key, { value, expires, lastModified: res.headers.get('last-modified') });
      while (this.cache.size > MAX_ENTRIES) this.cache.delete(this.cache.keys().next().value!);
      return value;
    } catch (e) {
      // stale data is better than none for a weather chip
      if (prev) {
        this.log.warn({ err: String(e) }, 'Weather refresh failed, serving stale data');
        return prev.value;
      }
      throw e;
    }
  }
}

export function parseCompact(json: MetCompact, location: LngLat): Forecast {
  const hours: WeatherStep[] = (json.properties?.timeseries ?? []).slice(0, 48).map((t) => ({
    time: t.time,
    temperature: t.data.instant.details.air_temperature ?? null,
    windSpeed: t.data.instant.details.wind_speed ?? null,
    windFrom: t.data.instant.details.wind_from_direction ?? null,
    precipitation: t.data.next_1_hours?.details?.precipitation_amount ?? null,
    symbol: t.data.next_1_hours?.summary?.symbol_code ?? null,
  }));
  const steps: ForecastStep[] = (json.properties?.timeseries ?? []).map(({ time, data }) => {
    const next = data.next_1_hours ?? data.next_6_hours;
    return {
      time,
      temperature: data.instant.details.air_temperature ?? null,
      windSpeed: data.instant.details.wind_speed ?? null,
      windFrom: data.instant.details.wind_from_direction ?? null,
      precipitation: next?.details?.precipitation_amount ?? null,
      symbol: next?.summary?.symbol_code ?? null,
      span: data.next_1_hours ? 1 : data.next_6_hours ? 6 : 0,
    };
  });
  return { location, updatedAt: json.properties?.meta?.updated_at ?? null, hours, steps, attribution: WEATHER_ATTRIBUTION };
}

const LOCAL = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
/** Hours of a day worth riding, as in the advice for today. */
const FIRST_HOUR = 6;
const LAST_HOUR = 21;

/** The forecast by days, from the hours that are still ahead; a day known only from one moment is left out. */
export function dailyForecast(steps: ForecastStep[], now: number): WeatherDay[] {
  const days = new Map<string, Array<ForecastStep & { hour: number }>>();
  for (const s of steps) {
    if (Date.parse(s.time) <= now - 3.6e6) continue;
    const [date, hour] = LOCAL.format(new Date(s.time)).split(' ');
    const h = Number(hour);
    if (h < FIRST_HOUR || h >= LAST_HOUR) continue;
    days.set(date, [...(days.get(date) ?? []), { ...s, hour: h }]);
  }
  const numbers = (l: Array<number | null>) => l.filter((v): v is number => v !== null);
  const out: WeatherDay[] = [];
  for (const [date, list] of days) {
    // a six-hour step that starts in the evening is mostly about the night
    const rainy = list.filter((s) => s.span === 1 || (s.span === 6 && s.hour + 6 <= LAST_HOUR));
    if (!rainy.length) continue;
    const temps = numbers(list.map((s) => s.temperature));
    const winds = numbers(list.map((s) => s.windSpeed));
    const rain = numbers(rainy.map((s) => s.precipitation));
    const total = rain.reduce((a, b) => a + b, 0);
    const wettest = rainy.reduce((a, b) => ((b.precipitation ?? 0) > (a.precipitation ?? 0) ? b : a));
    const noon = rainy.reduce((a, b) => (Math.abs(b.hour + b.span / 2 - 13) < Math.abs(a.hour + a.span / 2 - 13) ? b : a));
    out.push({
      date,
      low: temps.length ? Math.min(...temps) : null,
      high: temps.length ? Math.max(...temps) : null,
      wind: winds.length ? Math.max(...winds) : null,
      precipitation: rain.length ? Math.round(total * 10) / 10 : null,
      symbol: (rainy.find((s) => s.symbol?.includes('thunder')) ?? (total >= 0.5 ? wettest : noon)).symbol,
      ...(list.length > 1 && list.every((s) => s.span === 1) ? { hours: list.map(({ span: _s, hour: _h, ...step }) => step) } : {}),
    });
  }
  return out;
}

/** From the current hour on, at most 24 hourly steps. */
function trimPast({ steps, ...w }: Forecast): WeatherResponse {
  const from = Date.now() - 3.6e6;
  return { ...w, days: dailyForecast(steps, Date.now()), hours: w.hours.filter((h) => Date.parse(h.time) > from).slice(0, 24) };
}
