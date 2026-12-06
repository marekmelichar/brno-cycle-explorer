import type { FastifyInstance } from 'fastify';
import type { RouteRequest } from '@bce/shared';
import type { AppDeps } from '../app';
import { RoutingError } from '../adapters/routing/types';

const schema = {
  body: {
    type: 'object',
    required: ['waypoints', 'rideType', 'preference'],
    properties: {
      waypoints: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        items: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'number' } },
      },
      rideType: { type: 'string', enum: ['leisure', 'urban', 'ebike', 'sport'] },
      preference: { type: 'string', enum: ['max_paths', 'min_roads', 'min_climb', 'shortest'] },
      roundTrip: { type: 'boolean' },
      engine: { type: 'string', enum: ['brouter', 'valhalla'] },
      targetDistance: { type: 'number', minimum: 3000, maximum: 150000 },
    },
  },
} as const;

export function registerRoutingRoutes(app: FastifyInstance, { routing, noise }: AppDeps) {
  app.post<{ Body: RouteRequest }>('/api/route', { schema }, async (req, reply) => {
    const loop = !!req.body.roundTrip && !!req.body.targetDistance;
    if (req.body.waypoints.length < 2 && !loop) {
      reply.status(400);
      return { error: 'Zadejte alespoň start a cíl.', code: 'invalid' };
    }
    for (const [lon, lat] of req.body.waypoints) {
      if (!(lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90)) {
        reply.status(400);
        return { error: 'Neplatné souřadnice bodu trasy.', code: 'invalid' };
      }
    }
    try {
      const res = await routing.route(req.body);
      // how much of each variant runs along quiet / loud streets (cheap: tile lookups)
      if (noise.ready) {
        for (const c of res.candidates) {
          const p = noise.profile([c.coordinates]);
          c.noise = p ? { quietShare: p.quietShare, loudShare: p.loudShare } : null;
        }
      }
      return res;
    } catch (e) {
      const status = e instanceof RoutingError ? e.statusCode : 502;
      reply.status(status);
      return {
        error: e instanceof Error ? e.message : String(e),
        code: e instanceof RoutingError ? e.code : 'routing_unavailable',
        ...(e instanceof RoutingError && e.detail ? { detail: e.detail } : {}),
      };
    }
  });
}
