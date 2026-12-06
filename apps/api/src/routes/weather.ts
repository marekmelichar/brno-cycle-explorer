import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../app';

const schema = {
  querystring: {
    type: 'object',
    required: ['lat', 'lon'],
    properties: { lat: { type: 'number', minimum: -90, maximum: 90 }, lon: { type: 'number', minimum: -180, maximum: 180 } },
  },
} as const;

export function registerWeatherRoutes(app: FastifyInstance, { weather }: AppDeps) {
  app.get<{ Querystring: { lat: number; lon: number } }>('/api/weather', { schema }, async (req, reply) => {
    if (!weather.available) {
      reply.status(404);
      return { error: 'Počasí není nakonfigurováno (WEATHER_URL).', code: 'not_configured' };
    }
    try {
      const w = await weather.get([req.query.lon, req.query.lat]);
      reply.header('Cache-Control', 'public, max-age=600');
      return w;
    } catch (e) {
      reply.status(502);
      return { error: e instanceof Error ? e.message : String(e), code: 'weather_unavailable' };
    }
  });
}
