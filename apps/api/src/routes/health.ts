import type { FastifyInstance } from 'fastify';
import type { AppConfig, HealthResponse } from '@bce/shared';
import type { AppDeps } from '../app';
import { MultiRoutingProvider } from '../adapters/routing/multi';
import { NOISE_ATTRIBUTION } from '../services/noise-service';
import { CYCLE_ATTRIBUTION } from '../services/cycle-tiles-service';
import { WEATHER_ATTRIBUTION } from '../services/weather-service';
import { TRAFFIC_ATTRIBUTION } from '../services/traffic-service';

const started = Date.now();
const mb = (bytes: number) => Math.round(bytes / 1048576);

export function registerHealthRoutes(app: FastifyInstance, { config, infrastructure, routing, geocoder, stairs, noise, cycle, weather, traffic }: AppDeps) {
  app.get('/api/health', async (): Promise<HealthResponse> => {
    const meta = infrastructure.getMeta();
    return {
      status: meta.featureCount > 0 ? 'ok' : 'degraded',
      uptimeSeconds: Math.round((Date.now() - started) / 1000),
      version: config.version,
      dataset: { featureCount: meta.featureCount, lastRefreshed: meta.lastRefreshed, lastError: meta.lastError?.message ?? null },
      routing: { provider: routing.id, available: routing.available },
      cycleTiles: cycle.status(),
      memory: (({ rss, heapUsed, heapTotal }) => ({ rssMb: mb(rss), heapUsedMb: mb(heapUsed), heapTotalMb: mb(heapTotal) }))(process.memoryUsage()),
    };
  });

  app.get('/api/config', async (): Promise<AppConfig> => ({
    basemaps: config.basemaps,
    defaultBasemap: config.defaultBasemap,
    terrain: config.terrain,
    noise: { available: noise.available, attribution: NOISE_ATTRIBUTION },
    cycle: {
      available: cycle.available,
      ready: cycle.ready,
      attribution: CYCLE_ATTRIBUTION,
      dataDate: cycle.meta?.osmTimestamp ?? null,
      bbox: cycle.meta?.bbox ?? null,
      maxzoom: cycle.meta?.maxzoom ?? 14,
    },
    weather: { available: weather.available, attribution: WEATHER_ATTRIBUTION },
    traffic: { available: traffic.available, attribution: TRAFFIC_ATTRIBUTION },
    routing: {
      provider: routing.id,
      available: routing.available,
      description: routing.description,
      attribution: routing.attribution,
      engines: routing instanceof MultiRoutingProvider ? routing.engineInfo : [],
      defaultEngine: routing instanceof MultiRoutingProvider ? routing.defaultEngine : null,
    },
    geocoding: { provider: geocoder ? 'nominatim' : 'none', available: !!geocoder, attribution: geocoder?.attribution ?? '' },
    stairs: { available: stairs.available },
    dataImport: config.dataImport,
    infrastructureSource: config.arcgisLayerUrl,
  }));
}
