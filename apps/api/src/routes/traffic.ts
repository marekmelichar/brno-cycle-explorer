import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../app';

export function registerTrafficRoutes(app: FastifyInstance, { traffic }: AppDeps) {
  app.get('/api/traffic', async (_req, reply) => {
    if (!traffic.available) {
      reply.status(404);
      return { error: 'Živá doprava není nakonfigurována (TRAFFIC_JAMS_URL).', code: 'not_configured' };
    }
    try {
      const t = await traffic.get();
      reply.header('Cache-Control', 'public, max-age=60');
      return t;
    } catch (e) {
      reply.status(502);
      return { error: e instanceof Error ? e.message : String(e), code: 'traffic_unavailable' };
    }
  });
}
