import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { CycleTilesStatus } from '@bce/shared';
import { FileCache } from '../cache/file-cache';
import type { Logger } from './infrastructure-service';

/** cycle.json: published next to the tile archive by the "Cycle tiles" workflow (tiles/finish.mjs). */
export interface CycleTilesMeta {
  file: string;
  size: number;
  sha256: string;
  bbox: [number, number, number, number];
  minzoom: number;
  maxzoom: number;
  osmTimestamp: string;
  builtAt: string;
}

export interface CachedCycleTiles {
  meta: CycleTilesMeta;
  lastChecked: string;
}

/** Guards the disk of the server against a wrong URL or a broken release. */
const MAX_SIZE = 1024 ** 3;

export function parseCycleMeta(v: unknown): CycleTilesMeta {
  const m = (v ?? {}) as Partial<CycleTilesMeta>;
  const ok =
    typeof m.file === 'string' && /^[\w-][\w.-]*\.pmtiles$/.test(m.file) &&
    Number.isInteger(m.size) && m.size! > 0 && m.size! <= MAX_SIZE &&
    typeof m.sha256 === 'string' && /^[0-9a-f]{64}$/.test(m.sha256) &&
    Array.isArray(m.bbox) && m.bbox.length === 4 && m.bbox.every((x) => Number.isFinite(x)) &&
    Number.isInteger(m.maxzoom) &&
    typeof m.osmTimestamp === 'string' && Number.isFinite(Date.parse(m.osmTimestamp));
  if (!ok) throw new Error('Cyklistická vrstva: neplatná metadata.');
  return m as CycleTilesMeta;
}

/**
 * Cycling overlay from OpenStreetMap: one PMTiles archive built by GitHub Actions. The service keeps
 * a verified copy in the cache directory; the browser reads it by HTTP ranges (routes/cycle.ts).
 *
 * A download goes to a temporary file and is hashed on the way, so memory use does not depend on the
 * archive size. Only a file with the right size and SHA-256 gets its final name, and only then does
 * the pointer file (cycle-tiles.json, written atomically) move to it. Any failure keeps the old one.
 */
export class CycleTilesService {
  private current: CachedCycleTiles | null = null;
  private refreshPromise: Promise<void> | null = null;
  private lastError: { message: string; at: string } | null = null;

  constructor(
    private readonly metaUrl: string,
    private readonly dir: string,
    private readonly cache: FileCache<CachedCycleTiles>,
    private readonly log: Logger,
    private readonly timeoutMs = 600_000,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  get available() {
    return !!this.metaUrl;
  }

  get ready() {
    return !!this.current;
  }

  /** The archive to serve, or null while there is none. */
  get archive(): { path: string; size: number; etag: string } | null {
    const m = this.current?.meta;
    return m ? { path: this.fileFor(m), size: m.size, etag: `"${m.sha256.slice(0, 32)}"` } : null;
  }

  get meta(): CycleTilesMeta | null {
    return this.current?.meta ?? null;
  }

  status(): CycleTilesStatus {
    return {
      available: this.available,
      ready: this.ready,
      dataDate: this.current?.meta.osmTimestamp ?? null,
      sizeBytes: this.current?.meta.size ?? null,
      lastChecked: this.current?.lastChecked ?? null,
      refreshing: !!this.refreshPromise,
      lastError: this.lastError,
    };
  }

  async init(refreshHours: number): Promise<void> {
    if (!this.available) return;
    const cached = await this.cache.read();
    if (cached) {
      try {
        const meta = parseCycleMeta(cached.meta);
        if ((await hashFile(this.fileFor(meta))) !== meta.sha256) throw new Error('kontrolní součet nesouhlasí');
        this.current = cached;
      } catch (err) {
        this.log.warn({ err: String(err) }, 'Cached cycle tiles are not usable');
      }
    }
    this.refreshIfStale(refreshHours);
  }

  /** Called regularly: checks for a new release when the last successful check is old enough. */
  refreshIfStale(refreshHours: number): void {
    if (!this.available) return;
    const last = this.current?.lastChecked;
    if (!last || Date.now() - Date.parse(last) >= refreshHours * 3.6e6) this.refresh().catch(() => undefined);
  }

  refresh(): Promise<void> {
    this.refreshPromise ??= this.doRefresh().finally(() => {
      this.refreshPromise = null;
    });
    return this.refreshPromise;
  }

  private async doRefresh(): Promise<void> {
    const started = Date.now();
    try {
      const signal = AbortSignal.timeout(this.timeoutMs);
      const res = await this.fetchFn(this.metaUrl, { signal });
      if (!res.ok) throw new Error(`Cyklistická vrstva: metadata HTTP ${res.status}`);
      const meta = parseCycleMeta(await res.json());
      const isNew = meta.sha256 !== this.current?.meta.sha256;
      if (isNew) await this.download(meta, signal);
      const next: CachedCycleTiles = { meta, lastChecked: new Date().toISOString() };
      await this.cache.write(next);
      this.current = next;
      this.lastError = null;
      if (isNew) {
        await this.removeOthers(meta);
        this.log.info({ size: meta.size, osm: meta.osmTimestamp, ms: Date.now() - started }, 'Cycle tiles updated');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastError = { message, at: new Date().toISOString() };
      this.log.error({ err: message }, 'Cycle tiles refresh failed');
      throw err;
    }
  }

  private async download(meta: CycleTilesMeta, signal: AbortSignal): Promise<void> {
    const res = await this.fetchFn(new URL(meta.file, this.metaUrl), { signal });
    if (!res.ok || !res.body) throw new Error(`Cyklistická vrstva: soubor HTTP ${res.status}`);
    await fs.mkdir(this.dir, { recursive: true });
    const target = this.fileFor(meta);
    const tmp = `${target}.tmp`;
    const hash = createHash('sha256');
    let size = 0;
    const verify = new Transform({
      transform(chunk: Buffer, _enc, done) {
        size += chunk.length;
        if (size > meta.size) return done(new Error('Cyklistická vrstva: soubor je větší, než uvádějí metadata.'));
        hash.update(chunk);
        done(null, chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(res.body as never), verify, createWriteStream(tmp), { signal });
      if (size !== meta.size) throw new Error('Cyklistická vrstva: stažený soubor není celý.');
      if (hash.digest('hex') !== meta.sha256) throw new Error('Cyklistická vrstva: kontrolní součet nesouhlasí.');
      await fs.rename(tmp, target);
    } catch (err) {
      await fs.rm(tmp, { force: true });
      throw err;
    }
  }

  private fileFor(meta: CycleTilesMeta) {
    return path.join(this.dir, `cycle-tiles-${meta.sha256}.pmtiles`);
  }

  /** Old archives and leftovers of interrupted downloads. Open responses keep reading their file. */
  private async removeOthers(meta: CycleTilesMeta) {
    const keep = path.basename(this.fileFor(meta));
    for (const f of await fs.readdir(this.dir)) {
      if (/^cycle-tiles-[0-9a-f]{64}\.pmtiles(\.tmp)?$/.test(f) && f !== keep) await fs.rm(path.join(this.dir, f), { force: true }).catch(() => undefined);
    }
  }
}

async function hashFile(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

export const CYCLE_ATTRIBUTION = 'Cyklotrasy, povrch, zastávky, bike spoty a traily: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> (ODbL)';
