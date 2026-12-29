import type { FastifyInstance } from 'fastify';
import { PassThrough } from 'node:stream';
import { LOOP_STREAM, MAX_VIA, type LoopLine, type RouteCandidate, type RouteRequest } from '@bce/shared';
import type { AppDeps } from '../app';
import { limited } from './limits';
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
      strictPaved: { type: 'boolean' },
      roundTrip: { type: 'boolean' },
      engine: { type: 'string', enum: ['brouter', 'valhalla'] },
      targetDistance: { type: 'number', minimum: 3000, maximum: 150000 },
      via: {
        type: 'array',
        maxItems: MAX_VIA,
        items: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'number' } },
      },
    },
  },
} as const;

export function registerRoutingRoutes(app: FastifyInstance, { config, routing, noise }: AppDeps) {
  app.post<{ Body: RouteRequest }>('/api/route', { schema, config: limited(config.routeLimitPerMinute) }, async (req, reply) => {
    if (req.body.strictPaved && (req.body.engine !== 'brouter' || req.body.targetDistance || req.body.waypoints.length < 2)) {
      reply.status(400);
      return { error: 'Pevný povrch vyžaduje BRouter a konkrétní průjezdní body.', code: 'invalid' };
    }
    const loop = !!req.body.roundTrip && !!req.body.targetDistance;
    if (req.body.waypoints.length < 2 && !loop) {
      reply.status(400);
      return { error: 'Zadejte alespoň start a cíl.', code: 'invalid' };
    }
    if (req.body.via?.length && !(loop && req.body.waypoints.length === 1)) {
      reply.status(400);
      return { error: 'Místa na cestě patří jen k okruhu dané délky z jednoho startu.', code: 'invalid' };
    }
    for (const [lon, lat] of [...req.body.waypoints, ...(req.body.via ?? [])]) {
      if (!(lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90)) {
        reply.status(400);
        return { error: 'Neplatné souřadnice bodu trasy.', code: 'invalid' };
      }
    }
    // how much of each variant runs along quiet / loud streets (cheap: tile lookups)
    const addNoise = (c: RouteCandidate) => {
      if (!noise.ready) return;
      const p = noise.profile([c.coordinates]);
      c.noise = p ? { quietShare: p.quietShare, loudShare: p.loudShare } : null;
    };
    // The stream starts with the first loop, so an error before it is an ordinary response.
    let stream: PassThrough | null = null;
    const send = (line: LoopLine) => stream!.write(`${JSON.stringify(line)}\n`);
    try {
      if (loop && req.headers.accept?.includes(LOOP_STREAM)) {
        const gone = new AbortController();
        reply.raw.on('close', () => gone.abort());
        const { candidates: _sent, ...rest } = await routing.route(req.body, {
          signal: gone.signal,
          onCandidate: (c) => {
            if (gone.signal.aborted) return;
            addNoise(c);
            if (!stream) {
              stream = new PassThrough();
              // nginx would otherwise hold the lines back until the last one
              reply.header('X-Accel-Buffering', 'no').header('Cache-Control', 'no-store').type(LOOP_STREAM).send(stream);
            }
            send({ candidate: c });
          },
        });
        if (stream) {
          send({ done: rest });
          (stream as PassThrough).end();
        }
        return reply;
      }
      const res = await routing.route(req.body);
      res.candidates.forEach(addNoise);
      return res;
    } catch (e) {
      if (stream) {
        req.log.error({ err: e }, 'Loops stopped half way');
        (stream as PassThrough).end(); // without `done`: the app knows it is not complete
        return reply;
      }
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
