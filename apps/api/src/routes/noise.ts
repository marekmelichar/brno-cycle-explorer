import type { FastifyInstance } from 'fastify';
import type { LngLat } from '@bce/shared';
import type { AppDeps } from '../app';

const profileSchema = {
  body: {
    type: 'object',
    required: ['lines'],
    properties: {
      lines: {
        type: 'array',
        minItems: 1,
        maxItems: 50,
        items: { type: 'array', minItems: 2, maxItems: 20000, items: { type: 'array', minItems: 2, maxItems: 3, items: { type: 'number' } } },
      },
    },
  },
} as const;

export function registerNoiseRoutes(app: FastifyInstance, { noise }: AppDeps) {
  app.get('/api/noise/meta', async () => noise.getMeta());

  // Mapbox Vector Tiles, layer "noise" (properties: db, band). Empty tile = 204.
  app.get<{ Params: { z: string; x: string; y: string } }>('/api/noise/tiles/:z/:x/:y.pbf', async (req, reply) => {
    const [z, x, y] = [req.params.z, req.params.x, req.params.y].map(Number);
    if (![z, x, y].every(Number.isInteger) || z < 0 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) {
      reply.status(400);
      return { error: 'Neplatná dlaždice.', code: 'invalid' };
    }
    if (!noise.ready) {
      // not downloaded yet: no caching, so the map gets the data once it is there
      reply.header('Cache-Control', 'no-store');
      return reply.status(204).send();
    }
    const buf = noise.tile(z, x, y);
    reply.header('Cache-Control', 'public, max-age=86400');
    if (!buf) return reply.status(204).send();
    return reply.header('Content-Type', 'application/x-protobuf').header('Content-Encoding', 'gzip').send(buf);
  });

  app.post<{ Body: { lines: LngLat[][] } }>('/api/noise/profile', { schema: profileSchema }, async (req, reply) => {
    const p = noise.profile(req.body.lines);
    if (!p) {
      reply.status(503);
      return { error: 'Hluková mapa ještě není načtená.', code: 'data_unavailable', meta: noise.getMeta() };
    }
    return p;
  });
}
