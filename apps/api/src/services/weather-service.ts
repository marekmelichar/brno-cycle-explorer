import type { LngLat, WeatherResponse, WeatherStep } from '@bce/shared';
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
      };
    }>;
  };
}

interface Entry {
  value: WeatherResponse;
  expires: number;
  lastModified: string | null;
}

/** Locations are snapped to a ~0.05° grid (≈ 4–5 km): one request serves everyone nearby. */
const GRID = 0.05;
const MAX_ENTRIES = 200;
const MIN_TTL_MS = 10 * 60_000;

/**
 * Hourly weather for the next 24 hours from MET Norway (free, CC BY 4.0, commercial use allowed).
 * Their terms: identify the app in the User-Agent, at most 4 decimals in coordinates, respect
 * Expires and use If-Modified-Since. Responses are cached until they expire.
 */
export class WeatherService {
  private readonly cache = new Map<string, Entry>();
  private readonly pending = new Map<string, Promise<WeatherResponse>>();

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

  private async fetch(loc: LngLat, prev: Entry | undefined): Promise<WeatherResponse> {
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

export function parseCompact(json: MetCompact, location: LngLat): WeatherResponse {
  const hours: WeatherStep[] = (json.properties?.timeseries ?? []).slice(0, 48).map((t) => ({
    time: t.time,
    temperature: t.data.instant.details.air_temperature ?? null,
    windSpeed: t.data.instant.details.wind_speed ?? null,
    windFrom: t.data.instant.details.wind_from_direction ?? null,
    precipitation: t.data.next_1_hours?.details?.precipitation_amount ?? null,
    symbol: t.data.next_1_hours?.summary?.symbol_code ?? null,
  }));
  return { location, updatedAt: json.properties?.meta?.updated_at ?? null, hours, attribution: WEATHER_ATTRIBUTION };
}

/** From the current hour on, at most 24 hourly steps. */
function trimPast(w: WeatherResponse): WeatherResponse {
  const from = Date.now() - 3.6e6;
  return { ...w, hours: w.hours.filter((h) => Date.parse(h.time) > from).slice(0, 24) };
}
