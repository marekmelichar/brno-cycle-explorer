import { afterEach, describe, expect, it } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { FileCache } from '../src/cache/file-cache';
import { loadConfig } from '../src/config';
import { CycleTilesService, parseCycleMeta } from '../src/services/cycle-tiles-service';
import { parseRange, registerCycleRoutes } from '../src/routes/cycle';
import { silentLog } from './mock-arcgis';

const META_URL = 'https://release.test/download/cycle-tiles/cycle.json';
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

/** A release that can be changed or broken between refreshes. */
function release(body: Buffer) {
  const r = {
    body,
    meta: {} as Record<string, unknown>,
    metaStatus: 200,
    fileStatus: 200,
    offline: false,
    requests: [] as string[],
    publish(b: Buffer) {
      r.body = b;
      r.meta = { file: `cycle-${sha(b).slice(0, 12)}.pmtiles`, size: b.length, sha256: sha(b), bbox: [16, 48.75, 17.2, 49.6], minzoom: 0, maxzoom: 14, osmTimestamp: '2026-12-20T20:21:00.000Z', builtAt: '2026-12-21T03:00:00.000Z' };
    },
    fetch: (async (u: string | URL) => {
      const url = String(u);
      r.requests.push(url);
      if (r.offline) throw new TypeError('fetch failed');
      if (url === META_URL) return new Response(JSON.stringify(r.meta), { status: r.metaStatus });
      return new Response(new Uint8Array(r.body), { status: r.fileStatus });
    }) as unknown as typeof fetch,
  };
  r.publish(body);
  return r;
}

async function setup(body = randomBytes(5000)) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'bce-cycle-'));
  const rel = release(body);
  const make = () => new CycleTilesService(META_URL, dir, new FileCache(dir, 'cycle-tiles'), silentLog, 2000, rel.fetch);
  return { dir, rel, body, make, service: make() };
}

const archives = async (dir: string) => (await readdir(dir)).filter((f) => f.includes('.pmtiles'));

describe('cycle tiles: download', () => {
  it('stores a verified archive and reports the date of the OSM data', async () => {
    const { service, body, rel } = await setup();
    expect(service.ready).toBe(false);
    await service.refresh();
    expect(await readFile(service.archive!.path)).toEqual(body);
    expect(service.status()).toMatchObject({ available: true, ready: true, dataDate: '2026-12-20T20:21:00.000Z', sizeBytes: 5000, lastError: null });
    expect(rel.requests[1]).toMatch(/^https:\/\/release\.test\/download\/cycle-tiles\/cycle-[0-9a-f]{12}\.pmtiles$/);
  });

  it('does not download the same archive again', async () => {
    const { service, rel } = await setup();
    await service.refresh();
    await service.refresh();
    expect(rel.requests.filter((u) => u.endsWith('.pmtiles'))).toHaveLength(1);
  });

  it('swaps in a new release and removes the old file', async () => {
    const { service, rel, dir } = await setup();
    await service.refresh();
    const next = randomBytes(7000);
    rel.publish(next);
    await service.refresh();
    expect(await readFile(service.archive!.path)).toEqual(next);
    expect(await archives(dir)).toHaveLength(1);
  });

  it.each([
    ['a wrong checksum', (r: ReturnType<typeof release>) => { r.publish(randomBytes(6000)); r.meta.sha256 = 'a'.repeat(64); }, /kontrolní součet/],
    ['a truncated file', (r: ReturnType<typeof release>) => { r.publish(randomBytes(6000)); r.body = r.body.subarray(0, 3000); }, /není celý/],
    ['a file larger than announced', (r: ReturnType<typeof release>) => { r.publish(randomBytes(6000)); r.body = randomBytes(9000); }, /větší/],
    ['an unreachable source', (r: ReturnType<typeof release>) => { r.offline = true; }, /fetch failed/],
    ['a missing release', (r: ReturnType<typeof release>) => { r.metaStatus = 404; }, /HTTP 404/],
    ['a missing archive', (r: ReturnType<typeof release>) => { r.publish(randomBytes(6000)); r.fileStatus = 404; }, /HTTP 404/],
    ['invalid metadata', (r: ReturnType<typeof release>) => { r.meta = { file: '../../etc/passwd' }; }, /neplatná metadata/],
  ])('%s keeps the last valid archive', async (_name, breakIt, message) => {
    const { service, rel, body, dir } = await setup();
    await service.refresh();
    breakIt(rel);
    await expect(service.refresh()).rejects.toThrow(message);
    expect(await readFile(service.archive!.path)).toEqual(body);
    expect(service.status()).toMatchObject({ ready: true, sizeBytes: 5000, lastError: { message: expect.stringMatching(message) } });
    expect(await archives(dir)).toHaveLength(1); // no leftovers
  });

  it('starts from the disk when the source is down, and recovers from a damaged file', async () => {
    const { service, rel, make, body } = await setup();
    await service.refresh();
    rel.offline = true;
    const restarted = make();
    await restarted.init(24);
    expect(restarted.ready).toBe(true);

    await writeFile(service.archive!.path, 'damaged');
    const damaged = make();
    await damaged.init(24);
    expect(damaged.ready).toBe(false); // never serves a file that does not match
    await damaged.refresh().catch(() => undefined); // the attempt started by init (offline)
    rel.offline = false;
    await damaged.refresh();
    expect(await readFile(damaged.archive!.path)).toEqual(body);
  });

  it('accepts only plain file names, so metadata cannot point elsewhere', async () => {
    const { rel } = await setup();
    expect(parseCycleMeta(rel.meta)).toBeTruthy();
    for (const file of ['../x.pmtiles', 'https://evil.test/x.pmtiles', 'a/b.pmtiles', '.pmtiles', 'x.zip']) {
      expect(() => parseCycleMeta({ ...rel.meta, file })).toThrow();
    }
  });

  it('CYCLE_TILES_URL=none turns the layer off without any request', async () => {
    expect(loadConfig({ CYCLE_TILES_URL: 'none' } as NodeJS.ProcessEnv).cycleTilesUrl).toBe('');
    const { rel, dir } = await setup();
    const s = new CycleTilesService('', dir, new FileCache(dir, 'cycle-tiles'), silentLog, 2000, rel.fetch);
    await s.init(24);
    expect(s.available).toBe(false);
    expect(rel.requests).toEqual([]);
  });
});

describe('cycle tiles: HTTP ranges', () => {
  let app: FastifyInstance;
  afterEach(() => app?.close());

  async function server(refresh = true) {
    const s = await setup();
    if (refresh) await s.service.refresh();
    app = Fastify();
    registerCycleRoutes(app, { cycle: s.service });
    const get = (headers: Record<string, string> = {}, method: 'GET' | 'HEAD' = 'GET') => app.inject({ method, url: '/api/cycle/tiles.pmtiles', headers });
    return { ...s, get };
  }

  it('parses Range headers', () => {
    expect(parseRange(undefined, 100)).toBeNull();
    expect(parseRange('bytes=0-9', 100)).toEqual([0, 9]);
    expect(parseRange('bytes=90-', 100)).toEqual([90, 99]);
    expect(parseRange('bytes=-10', 100)).toEqual([90, 99]);
    expect(parseRange('bytes=-500', 100)).toEqual([0, 99]);
    expect(parseRange('bytes=50-5000', 100)).toEqual([50, 99]);
    expect(parseRange('bytes=100-', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=-0', 100)).toBe('unsatisfiable');
    for (const bad of ['bytes=9-0', 'bytes=-', 'items=0-9', 'bytes=0-1,5-6', 'bytes=a-b']) expect(parseRange(bad, 100)).toBeNull();
  });

  it('answers a range with 206 and exactly those bytes', async () => {
    const { get, body } = await server();
    const r = await get({ range: 'bytes=100-299' });
    expect(r.statusCode).toBe(206);
    expect(r.headers['content-range']).toBe('bytes 100-299/5000');
    expect(r.headers['content-length']).toBe('200');
    expect(r.headers['accept-ranges']).toBe('bytes');
    expect(r.rawPayload).toEqual(body.subarray(100, 300));
    // the first request of the pmtiles library asks for 16 kB, more than this file has
    expect((await get({ range: 'bytes=0-16383' })).headers['content-range']).toBe('bytes 0-4999/5000');
  });

  it('answers a range outside the file with 416', async () => {
    const { get } = await server();
    const r = await get({ range: 'bytes=5000-6000' });
    expect(r.statusCode).toBe(416);
    expect(r.headers['content-range']).toBe('bytes */5000');
  });

  it('serves the whole file without a range, and only headers for HEAD', async () => {
    const { get, body } = await server();
    const full = await get();
    expect(full.statusCode).toBe(200);
    expect(full.rawPayload).toEqual(body);
    const head = await get({}, 'HEAD');
    expect(head.statusCode).toBe(200);
    expect(head.headers['content-length']).toBe('5000');
    expect(head.rawPayload).toHaveLength(0);
  });

  it('uses a strong ETag that changes with the archive (304, If-Range)', async () => {
    const { get, rel, service } = await server();
    const etag = String((await get({ range: 'bytes=0-9' })).headers.etag);
    expect(etag).toMatch(/^"[0-9a-f]{32}"$/);
    expect((await get({ 'if-none-match': etag })).statusCode).toBe(304);
    expect((await get({ range: 'bytes=0-9', 'if-range': etag })).statusCode).toBe(206);

    rel.publish(randomBytes(6000));
    await service.refresh();
    const after = await get({ range: 'bytes=0-9', 'if-none-match': etag });
    expect(after.statusCode).toBe(206);
    expect(after.headers.etag).not.toBe(etag);
    expect((await get({ range: 'bytes=0-9', 'if-range': etag })).statusCode).toBe(200); // old copy: send all
  });

  it('answers 503 (not cached) while there is no archive', async () => {
    const { get } = await server(false);
    const r = await get({ range: 'bytes=0-9' });
    expect(r.statusCode).toBe(503);
    expect(r.json().code).toBe('data_unavailable');
    expect(r.headers['cache-control']).toBe('no-store');
  });
});
