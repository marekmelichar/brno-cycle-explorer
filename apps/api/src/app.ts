import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import type { ApiConfig } from './config';
import type { InfrastructureService } from './services/infrastructure-service';
import type { RoutingProvider } from './adapters/routing/types';
import type { NominatimGeocoder } from './adapters/geocoding/nominatim';
import type { StairsService } from './services/stairs-service';
import type { NoiseService } from './services/noise-service';
import type { CycleTilesService } from './services/cycle-tiles-service';
import type { WeatherService } from './services/weather-service';
import type { TrafficService } from './services/traffic-service';
import { registerTrafficRoutes } from './routes/traffic';
import { registerNoiseRoutes } from './routes/noise';
import { registerCycleRoutes } from './routes/cycle';
import { registerWeatherRoutes } from './routes/weather';
import { registerHealthRoutes } from './routes/health';
import { registerInfrastructureRoutes } from './routes/infrastructure';
import { registerRoutingRoutes } from './routes/routing';
import { registerGeocodeRoutes } from './routes/geocode';
import { registerStairsRoutes } from './routes/stairs';

export interface AppDeps {
  config: ApiConfig;
  infrastructure: InfrastructureService;
  routing: RoutingProvider;
  geocoder: NominatimGeocoder | null;
  stairs: StairsService;
  noise: NoiseService;
  cycle: CycleTilesService;
  weather: WeatherService;
  traffic: TrafficService;
}

export async function buildApp(deps: AppDeps, opts: { logger?: boolean | object } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ?? { level: deps.config.logLevel },
    bodyLimit: 30 * 1024 * 1024,
    // Only our own proxies (private addresses) may say who the client is: a visitor who sends their
    // own X-Forwarded-For must not get around the limits.
    trustProxy: ['loopback', 'linklocal', 'uniquelocal'],
  });
  await app.register(cors, { origin: deps.config.corsOrigin });
  await app.register(rateLimit, { global: false }); // each route sets its own, see routes/limits.ts
  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (status === 429) return reply.status(429).send({ error: 'Příliš mnoho požadavků najednou. Zkus to za chvíli.', code: 'too_many' });
    if (status >= 500) req.log.error({ err }, 'Request failed');
    reply.status(status).send({ error: status >= 500 && !err.statusCode ? 'Interní chyba serveru.' : err.message, code: status === 400 ? 'invalid' : 'server_error' });
  });
  registerHealthRoutes(app, deps);
  registerInfrastructureRoutes(app, deps);
  registerRoutingRoutes(app, deps);
  registerGeocodeRoutes(app, deps);
  registerStairsRoutes(app, deps);
  registerNoiseRoutes(app, deps);
  registerCycleRoutes(app, deps);
  registerWeatherRoutes(app, deps);
  registerTrafficRoutes(app, deps);
  return app;
}
