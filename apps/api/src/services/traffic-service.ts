import type { LngLat, TrafficIncident, TrafficIncidentKind, TrafficJam, TrafficResponse } from '@bce/shared';
import type { Logger } from './infrastructure-service';

export const TRAFFIC_ATTRIBUTION =
  'Doprava: <a href="https://data.brno.cz" target="_blank" rel="noreferrer">město Brno</a>, Waze (CC BY 4.0)';

/** Jams published in this window count as current (the feed adds a new record per report). */
const JAM_WINDOW_MS = 30 * 60_000;
/** Accidents, closures and hazards stay relevant longer than a jam. */
const ALERT_WINDOW_MS = 2 * 3600_000;
const MAX_RECORDS = 2000;

/**
 * Waze road types that are not roads for cars: walking trail 5, off-road 8, pedestrian 10,
 * stairway 16, private 17, railroad 18, runway 19, parking lot 20.
 */
const OFF_ROAD = new Set([5, 8, 10, 16, 17, 18, 19, 20]);
/** Street 1 and narrow street 22: one slow car (rubbish truck, someone parking) makes a "jam" there. */
const LOCAL = new Set([1, 22]);

export interface RawJam {
  attributes: { uuid?: string; level?: number; speedKMH?: number; delay?: number; length?: number; street?: string; roadType?: string | number; pubMillis?: number };
  geometry?: { paths?: number[][][] };
}
export interface RawAlert {
  attributes: { uuid?: string; type?: string; subtype?: string; street?: string; roadType?: string | number; reliability?: number; pubMillis?: number };
  geometry?: { x?: number; y?: number };
}

const r5 = (v: number) => Math.round(v * 1e5) / 1e5;

/**
 * Keeps jams that are plausibly real hold-ups of traffic:
 * - not on parking lots, private or off-road ways,
 * - on local streets only with a real delay (≥ 2 min) and heavy level (≥ 3),
 * - elsewhere with ≥ 1 min delay or level ≥ 3; level 5 / delay −1 = standing traffic or closed,
 * - at least 50 m long; the same spot reported again within the window counts once (newest).
 */
export function filterJams(raw: RawJam[], skipped: TrafficResponse['skipped']): TrafficJam[] {
  const byKey = new Map<string, TrafficJam>();
  for (const f of raw) {
    const a = f.attributes;
    const path = f.geometry?.paths?.[0];
    if (!path || path.length < 2) continue;
    const road = Number(a.roadType ?? 0);
    const level = a.level ?? 0;
    const delay = a.delay ?? 0;
    const length = a.length ?? 0;
    if (OFF_ROAD.has(road)) {
      skipped.offRoad++;
      continue;
    }
    const standing = level >= 5 || delay === -1;
    if (!standing && LOCAL.has(road) && !(delay >= 120 && level >= 3)) {
      skipped.local++;
      continue;
    }
    if (!standing && (length < 50 || !(delay >= 60 || level >= 3))) {
      skipped.noDelay++;
      continue;
    }
    const coordinates = path.map(([x, y]) => [r5(x), r5(y)] as LngLat);
    const start = coordinates[0];
    const end = coordinates[coordinates.length - 1];
    const key = `${a.street ?? ''}|${road}|${start[0].toFixed(4)},${start[1].toFixed(4)}|${end[0].toFixed(4)},${end[1].toFixed(4)}`;
    const jam: TrafficJam = {
      id: String(a.uuid ?? key),
      level: standing ? 5 : Math.max(1, Math.min(4, level)),
      speed: Number.isFinite(a.speedKMH) ? Math.round(a.speedKMH!) : null,
      delay: standing || !(delay > 0) ? null : delay,
      length: Math.round(length),
      street: a.street ?? '',
      at: new Date(a.pubMillis ?? 0).toISOString(),
      coordinates,
    };
    const prev = byKey.get(key);
    if (prev) {
      skipped.duplicate++;
      if (prev.at >= jam.at) continue;
    }
    byKey.set(key, jam);
  }
  return [...byKey.values()];
}

/**
 * Accidents, road closures and hazards ON the road (objects, lane closed, construction, broken
 * traffic lights). Hazards on the shoulder, weather reports and "jam" reports (covered by the jams)
 * are left out. Hazards need Waze reliability ≥ 6 (of 10); the same report nearby counts once.
 */
export function filterAlerts(raw: RawAlert[], skipped: TrafficResponse['skipped']): TrafficIncident[] {
  const byKey = new Map<string, TrafficIncident>();
  for (const f of raw) {
    const a = f.attributes;
    const x = f.geometry?.x;
    const y = f.geometry?.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const subtype = a.subtype ?? '';
    let kind: TrafficIncidentKind | null = null;
    if (a.type === 'ACCIDENT') kind = 'accident';
    else if (a.type === 'ROAD_CLOSED') kind = 'closure';
    else if (a.type === 'HAZARD' && subtype.startsWith('HAZARD_ON_ROAD') && (a.reliability ?? 0) >= 6) kind = 'hazard';
    if (!kind) continue;
    const position: LngLat = [r5(x!), r5(y!)];
    // ~50 m grid: several drivers reporting the same thing
    const key = `${kind}|${subtype}|${Math.round(x! / 0.0007)},${Math.round(y! / 0.0005)}`;
    const inc: TrafficIncident = { id: String(a.uuid ?? key), kind, subtype, street: a.street ?? '', at: new Date(a.pubMillis ?? 0).toISOString(), position };
    const prev = byKey.get(key);
    if (prev) {
      skipped.duplicate++;
      if (prev.at >= inc.at) continue;
    }
    byKey.set(key, inc);
  }
  return [...byKey.values()];
}

/**
 * Live traffic for Brno from the city's Waze feeds (open data, CC BY 4.0). Fetched on demand, at
 * most once per refresh interval however many people look (no requests while nobody does).
 * If the city service fails, the last good data is served (the response says how old it is).
 */
export class TrafficService {
  private current: TrafficResponse | null = null;
  private fetchedAt = 0;
  private pending: Promise<TrafficResponse> | null = null;

  constructor(
    private readonly jamsUrl: string,
    private readonly alertsUrl: string,
    private readonly refreshMs: number,
    private readonly log: Logger,
    private readonly timeoutMs = 20_000,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  get available() {
    return !!this.jamsUrl;
  }

  async get(): Promise<TrafficResponse> {
    if (this.current && Date.now() - this.fetchedAt < this.refreshMs) return this.current;
    this.pending ??= this.load().finally(() => (this.pending = null));
    try {
      return await this.pending;
    } catch (e) {
      if (this.current) {
        this.log.warn({ err: String(e) }, 'Traffic refresh failed, serving stale data');
        return this.current;
      }
      throw e;
    }
  }

  private async query<T>(url: string, where: string, outFields: string): Promise<T[]> {
    const q = new URLSearchParams({ where, outFields, outSR: '4326', orderByFields: 'pubMillis DESC', resultRecordCount: String(MAX_RECORDS), f: 'json' });
    const res = await this.fetchFn(`${url}/query?${q}`, { signal: AbortSignal.timeout(this.timeoutMs) });
    if (!res.ok) throw new Error(`Doprava: HTTP ${res.status}`);
    const json = (await res.json()) as { features?: T[]; error?: { message?: string } };
    if (json.error) throw new Error(`Doprava: ${json.error.message ?? 'chyba služby'}`);
    return json.features ?? [];
  }

  private async load(): Promise<TrafficResponse> {
    const now = Date.now();
    const [jams, alerts] = await Promise.all([
      this.query<RawJam>(this.jamsUrl, `pubMillis > ${now - JAM_WINDOW_MS}`, 'uuid,level,speedKMH,delay,length,street,roadType,pubMillis'),
      this.alertsUrl
        ? this.query<RawAlert>(this.alertsUrl, `pubMillis > ${now - ALERT_WINDOW_MS} AND type IN ('ACCIDENT','ROAD_CLOSED','HAZARD')`, 'uuid,type,subtype,street,roadType,reliability,pubMillis')
        : Promise.resolve([] as RawAlert[]),
    ]);
    const skipped = { local: 0, noDelay: 0, offRoad: 0, duplicate: 0 };
    const value: TrafficResponse = {
      updatedAt: new Date(now).toISOString(),
      jams: filterJams(jams, skipped),
      incidents: filterAlerts(alerts, skipped),
      skipped,
      attribution: TRAFFIC_ATTRIBUTION,
    };
    this.current = value;
    this.fetchedAt = now;
    return value;
  }
}
