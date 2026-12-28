import path from 'node:path';
import type { BasemapStyle, TerrainConfig } from '@bce/shared';

export interface ApiConfig {
  port: number;
  host: string;
  logLevel: string;
  cacheDir: string;
  arcgisLayerUrl: string;
  arcgisTimeoutMs: number;
  arcgisBatchSize: number;
  refreshIntervalHours: number;
  refreshOnStartIfOlderThanHours: number;
  /** Enabled routing engines in order of preference (first = default); empty = routing off. */
  routingEngines: Array<'brouter' | 'valhalla'>;
  valhallaUrl: string;
  brouterUrl: string;
  /** Backup for our own BRouter (down, or no data for the place); null = none. */
  brouterFallbackUrl: string | null;
  routingTimeoutMs: number;
  geocoderUrl: string;
  geocoderUserAgent: string;
  geocoderEnabled: boolean;
  corsOrigin: string | boolean;
  /** Lets anyone who reaches the API replace the city data by hand: only for private instances. */
  dataImport: boolean;
  /** Requests per minute from one address; 0 = no limit. */
  routeLimitPerMinute: number;
  geocodeLimitPerMinute: number;
  /** Overpass endpoints tried in order (first that answers wins); empty = stairs finder off. */
  overpassUrls: string[];
  overpassTimeoutMs: number;
  /** Area searched for stairs: [minLon, minLat, maxLon, maxLat]. */
  stairsBbox: [number, number, number, number];
  stairsRefreshDays: number;
  basemaps: BasemapStyle[];
  defaultBasemap: string;
  terrain: TerrainConfig | null;
  /** ArcGIS FeatureServer layer of the noise map; empty = noise features off. */
  noiseLayerUrl: string;
  noiseRefreshDays: number;
  /** cycle.json of the cycling overlay (OSM tiles built by GitHub Actions); empty = layer off. */
  cycleTilesUrl: string;
  /** Hours between checks for a new tile archive. */
  cycleTilesRefreshHours: number;
  /** MET Norway locationforecast endpoint; empty = weather off. */
  weatherUrl: string;
  /** MET Norway requires an identifying User-Agent (app name + contact or site). */
  weatherUserAgent: string;
  /** City of Brno Waze feeds (ArcGIS FeatureServer layers); empty jams URL = traffic off. */
  trafficJamsUrl: string;
  trafficAlertsUrl: string;
  /** Seconds between fetches of the city feed. */
  trafficRefreshSeconds: number;
  version: string;
}

export const DEFAULT_ARCGIS_URL =
  'https://services6.arcgis.com/fUWVlHWZNxUvTUh8/ArcGIS/rest/services/cykloopatreni_realizovana_opendata/FeatureServer/0';

const OFM_ATTR = '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> Data z <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';

/** The first one is the default (unless DEFAULT_BASEMAP says otherwise). */
export const DEFAULT_BASEMAPS: BasemapStyle[] = [
  {
    id: 'cuzk-aerial',
    label: 'Letecká (ortofoto ČÚZK)',
    url: 'https://tiles.openfreemap.org/styles/liberty',
    dark: true,
    attribution: OFM_ATTR,
    variant: 'aerial',
    imagery: {
      url: 'https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO_WM/MapServer/tile/{z}/{y}/{x}',
      minzoom: 6,
      maxzoom: 20,
      // the terms ask for the source with the year of the data and a link to them; ČÚZK renews one half of the country every spring
      attribution:
        'Ortofoto: <a href="https://cuzk.gov.cz/Predpisy/Podminky-poskytovani-prostor-dat-a-sitovych-sluzeb/Podminky-poskytovani-prostorovych-dat-CUZK.aspx" target="_blank">ČÚZK, 2024–2025</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC BY 4.0</a>)',
    },
  },
  { id: 'bce-cycling', label: 'Cyklo (OpenFreeMap, zvýrazněné stezky)', url: 'https://tiles.openfreemap.org/styles/liberty', dark: false, attribution: OFM_ATTR, variant: 'cycling' },
  { id: 'bce-cycling-night', label: 'Cyklo v noci', url: 'https://tiles.openfreemap.org/styles/liberty', dark: true, attribution: OFM_ATTR, variant: 'cycling', nightOf: 'bce-cycling' },
  { id: 'bce-topo', label: 'Topo (OpenFreeMap, vrstevnice)', url: 'https://tiles.openfreemap.org/styles/liberty', dark: false, attribution: OFM_ATTR, variant: 'topo' },
  { id: 'bce-topo-night', label: 'Topo v noci', url: 'https://tiles.openfreemap.org/styles/liberty', dark: true, attribution: OFM_ATTR, variant: 'topo', nightOf: 'bce-topo' },
  {
    id: 'cyclosm',
    label: 'CyclOSM (podrobná mapa pro kola)',
    url: 'https://tiles.openfreemap.org/styles/liberty',
    dark: false,
    attribution: OFM_ATTR,
    variant: 'raster',
    // run by OpenStreetMap France from donations, under the tile usage policy of OSM: no bulk downloads, no offline copies
    imagery: {
      url: 'https://a.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
      minzoom: 0,
      maxzoom: 20,
      attribution:
        '<a href="https://www.cyclosm.org" target="_blank">CyclOSM</a>, <a href="https://www.openstreetmap.fr" target="_blank">OpenStreetMap France</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
    },
  },
  { id: 'ofm-dark', label: 'Tmavá (OpenFreeMap Dark)', url: 'https://tiles.openfreemap.org/styles/dark', dark: true, attribution: OFM_ATTR },
];

export const DEFAULT_NOISE_URL = 'https://gis.brno.cz/ags1/rest/services/ODAE/ODAE_uroven_hluku_2022/FeatureServer/0';
export const DEFAULT_CYCLE_TILES_URL = 'https://github.com/marekmelichar/brno-cycle-explorer/releases/download/cycle-tiles/cycle.json';
export const DEFAULT_TRAFFIC_JAMS_URL = 'https://gis.brno.cz/ags1/rest/services/Hosted/WazeJams/FeatureServer/0';
export const DEFAULT_TRAFFIC_ALERTS_URL = 'https://gis.brno.cz/ags1/rest/services/Hosted/WazeAlerts/FeatureServer/0';
export const DEFAULT_WEATHER_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const off = (v: string | undefined, d: string) => (v === undefined ? d : v === 'none' ? '' : v.trim());

/** AWS Open Data "Terrain Tiles" (Mapzen, terrarium PNG): free, no key, global. */
export const DEFAULT_TERRAIN_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const TERRAIN_ATTR = '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank">Terrain Tiles</a> (Mapzen, AWS)';

/** TERRAIN_TILES_URL="" or "none" turns hill shading and 3D off; TERRAIN_ENCODING=terrarium|mapbox. */
export function parseTerrain(env: NodeJS.ProcessEnv): TerrainConfig | null {
  const url = (env.TERRAIN_TILES_URL ?? DEFAULT_TERRAIN_URL).trim();
  if (!url || url === 'none' || !url.includes('{z}')) return null;
  return {
    url,
    encoding: env.TERRAIN_ENCODING === 'mapbox' ? 'mapbox' : 'terrarium',
    maxzoom: num(env.TERRAIN_MAXZOOM, 15),
    attribution: env.TERRAIN_ATTRIBUTION ?? TERRAIN_ATTR,
  };
}

function num(v: string | undefined, d: number): number {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : d;
}

/**
 * ROUTING_ENGINES="brouter,valhalla" (default; first = default engine). ROUTING_PROVIDER=none turns
 * routing off; the older ROUTING_PROVIDER=valhalla keeps working as "valhalla only".
 */
export function parseEngines(env: NodeJS.ProcessEnv): Array<'brouter' | 'valhalla'> {
  if (env.ROUTING_PROVIDER === 'none') return [];
  const raw = env.ROUTING_ENGINES ?? (env.ROUTING_PROVIDER === 'valhalla' ? 'valhalla' : 'brouter,valhalla');
  const list = raw.split(',').map((x) => x.trim()).filter((x): x is 'brouter' | 'valhalla' => x === 'brouter' || x === 'valhalla');
  return [...new Set(list)];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  let basemaps = DEFAULT_BASEMAPS;
  if (env.BASEMAP_STYLES) {
    try {
      const parsed = JSON.parse(env.BASEMAP_STYLES) as BasemapStyle[];
      if (Array.isArray(parsed) && parsed.length && parsed.every((b) => b.id && b.url && b.label)) basemaps = parsed;
    } catch {
      // keep defaults; logged at startup
    }
  }
  const cors = env.CORS_ORIGIN;
  return {
    port: num(env.API_PORT ?? env.PORT, 3001),
    host: env.API_HOST ?? '0.0.0.0',
    logLevel: env.LOG_LEVEL ?? 'info',
    cacheDir: path.resolve(env.CACHE_DIR ?? path.join(process.cwd(), 'data-cache')),
    arcgisLayerUrl: env.ARCGIS_LAYER_URL ?? DEFAULT_ARCGIS_URL,
    arcgisTimeoutMs: num(env.ARCGIS_TIMEOUT_MS, 30000),
    arcgisBatchSize: num(env.ARCGIS_BATCH_SIZE, 500),
    refreshIntervalHours: num(env.DATA_REFRESH_INTERVAL_HOURS, 24),
    refreshOnStartIfOlderThanHours: num(env.DATA_REFRESH_ON_START_HOURS, 24),
    routingEngines: parseEngines(env),
    valhallaUrl: (env.VALHALLA_URL ?? 'https://valhalla1.openstreetmap.de').replace(/\/$/, ''),
    brouterUrl: (env.BROUTER_URL ?? 'https://brouter.de').replace(/\/$/, ''),
    brouterFallbackUrl: env.BROUTER_FALLBACK_URL?.replace(/\/$/, '') || null,
    routingTimeoutMs: num(env.ROUTING_TIMEOUT_MS, 30000),
    geocoderUrl: (env.GEOCODER_URL ?? 'https://nominatim.openstreetmap.org').replace(/\/$/, ''),
    geocoderUserAgent: env.GEOCODER_USER_AGENT ?? 'BrnoCycleExplorer/1.0 (self-hosted open-source app)',
    geocoderEnabled: env.GEOCODER_ENABLED !== 'false',
    overpassUrls: (env.OVERPASS_URLS ?? 'https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter,https://overpass.private.coffee/api/interpreter')
      .split(',')
      .map((u) => u.trim().replace(/\/$/, ''))
      .filter(Boolean),
    overpassTimeoutMs: num(env.OVERPASS_TIMEOUT_MS, 90000),
    stairsBbox: parseBbox(env.STAIRS_BBOX) ?? [16.45, 49.12, 16.75, 49.3],
    stairsRefreshDays: num(env.STAIRS_REFRESH_DAYS, 7),
    corsOrigin: cors === undefined || cors === '' ? true : cors === 'false' ? false : cors,
    dataImport: env.DATA_IMPORT === 'true',
    routeLimitPerMinute: Math.max(0, num(env.ROUTE_LIMIT_PER_MINUTE, 30)),
    geocodeLimitPerMinute: Math.max(0, num(env.GEOCODE_LIMIT_PER_MINUTE, 60)),
    basemaps,
    defaultBasemap: env.DEFAULT_BASEMAP && basemaps.some((b) => b.id === env.DEFAULT_BASEMAP) ? env.DEFAULT_BASEMAP : basemaps[0].id,
    terrain: parseTerrain(env),
    noiseLayerUrl: off(env.NOISE_LAYER_URL, DEFAULT_NOISE_URL).replace(/\/$/, ''),
    noiseRefreshDays: num(env.NOISE_REFRESH_DAYS, 30),
    cycleTilesUrl: off(env.CYCLE_TILES_URL, DEFAULT_CYCLE_TILES_URL),
    cycleTilesRefreshHours: Math.max(1, num(env.CYCLE_TILES_REFRESH_HOURS, 1)),
    weatherUrl: off(env.WEATHER_URL, DEFAULT_WEATHER_URL),
    weatherUserAgent: env.WEATHER_USER_AGENT ?? env.GEOCODER_USER_AGENT ?? 'BrnoCycleExplorer/1.0 (self-hosted open-source app)',
    trafficJamsUrl: off(env.TRAFFIC_JAMS_URL, DEFAULT_TRAFFIC_JAMS_URL).replace(/\/$/, ''),
    trafficAlertsUrl: off(env.TRAFFIC_ALERTS_URL, DEFAULT_TRAFFIC_ALERTS_URL).replace(/\/$/, ''),
    trafficRefreshSeconds: Math.max(60, num(env.TRAFFIC_REFRESH_SECONDS, 120)),
    version: env.APP_VERSION ?? '1.0.0',
  };
}

/** "minLon,minLat,maxLon,maxLat" → bbox, or null when invalid. */
function parseBbox(v: string | undefined): [number, number, number, number] | null {
  if (!v) return null;
  const b = v.split(',').map(Number);
  if (b.length !== 4 || b.some((x) => !Number.isFinite(x)) || b[0] >= b[2] || b[1] >= b[3]) return null;
  return b as [number, number, number, number];
}
