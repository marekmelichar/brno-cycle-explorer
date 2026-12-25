import { open } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../app';

/**
 * One byte range of a Range header: [first, last], null = no usable range (serve the whole file, as
 * RFC 9110 allows for unknown units, bad syntax and multiple ranges), "unsatisfiable" = 416.
 */
export function parseRange(header: string | undefined, size: number): [number, number] | null | 'unsatisfiable' {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) {
    const suffix = Number(m[2]);
    return suffix === 0 ? 'unsatisfiable' : [Math.max(0, size - suffix), size - 1];
  }
  const first = Number(m[1]);
  const last = m[2] ? Number(m[2]) : size - 1;
  if (m[2] && last < first) return null;
  return first >= size ? 'unsatisfiable' : [first, Math.min(last, size - 1)];
}

export function registerCycleRoutes(app: FastifyInstance, { cycle }: Pick<AppDeps, 'cycle'>) {
  // The PMTiles archive (layers cycle_routes, cycle_ways, cycle_poi). HEAD comes with it for free.
  app.get('/api/cycle/tiles.pmtiles', async (req, reply) => {
    const archive = cycle.archive;
    if (!archive) {
      reply.header('Cache-Control', 'no-store').status(503);
      return { error: 'Cyklistická vrstva není k dispozici.', code: 'data_unavailable' };
    }
    const { size, etag } = archive;
    // no-cache = keep it, but ask first: the ETag changes when a new archive is swapped in
    reply.header('Accept-Ranges', 'bytes').header('ETag', etag).header('Cache-Control', 'no-cache');
    const tags = req.headers['if-none-match']?.split(',').map((t) => t.trim().replace(/^W\//, ''));
    if (tags?.some((t) => t === etag || t === '*')) return reply.status(304).send();

    const ifRange = req.headers['if-range'];
    const range = ifRange === undefined || ifRange === etag ? parseRange(req.headers.range, size) : null;
    if (range === 'unsatisfiable') {
      return reply.status(416).header('Content-Range', `bytes */${size}`).send();
    }
    const [start, end] = range ?? [0, size - 1];
    // open first: a missing file is a clean error, and an archive swap cannot interrupt this response
    const file = await open(archive.path);
    if (range) reply.status(206).header('Content-Range', `bytes ${start}-${end}/${size}`);
    reply.header('Content-Type', 'application/octet-stream').header('Content-Length', end - start + 1);
    // Fastify reads the body of a HEAD response and throws it away: one byte is enough
    return reply.send(file.createReadStream({ start, end: req.method === 'HEAD' ? start : end }));
  });
}
