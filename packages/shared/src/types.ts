import type { InfraCategory } from './categories';

export type LngLat = [number, number];

/** Original attributes as published by the municipality (kept verbatim for inspection). */
export interface MunicipalProperties {
  ObjectId?: number;
  ogcfid?: number;
  typ_opatreni?: string | null;
  rok_realizace?: number | null;
  delka?: number | null;
  datum_exportu?: string | number | null;
  Shape__Length?: number | null;
  GlobalID?: string;
  [key: string]: unknown;
}

export interface InfraFeatureProperties {
  /** Stable numeric id (ObjectId) used for feature-state highlighting */
  id: number;
  category: InfraCategory;
  originalType: string | null;
  year: number | null;
  /** Length recorded by the municipality (delka, metres) */
  recordedLength: number | null;
  /** Geodesic length computed from the WGS84 geometry (metres) */
  geodesicLength: number;
  source: 'official' | 'imported';
  original: MunicipalProperties;
}

export interface InfraFeature {
  type: 'Feature';
  id: number;
  geometry:
    | { type: 'LineString'; coordinates: LngLat[] }
    | { type: 'MultiLineString'; coordinates: LngLat[][] };
  properties: InfraFeatureProperties;
}

export interface InfraFeatureCollection {
  type: 'FeatureCollection';
  features: InfraFeature[];
}

/** Language-neutral warnings about the downloaded / imported dataset. */
export type DataWarning =
  | { code: 'mercator_converted' }
  | { code: 'missing_fields'; fields: string[] }
  | { code: 'skipped_no_geometry'; count: number }
  | { code: 'no_geojson_support' }
  | { code: 'unexpected_geometry'; type: string }
  | { code: 'partial'; received: number; expected: number };

export interface DatasetMeta {
  source: 'official' | 'imported' | 'none';
  sourceUrl: string;
  layerName: string | null;
  featureCount: number;
  expectedCount: number | null;
  /** ISO timestamp of the last successful download */
  lastRefreshed: string | null;
  /** Latest value of datum_exportu in the records */
  latestExportDate: string | null;
  lastError: { message: string; at: string; code?: 'data_unavailable' } | null;
  /** Data-quality notes about the source (codes; plain strings only in caches written before 15 Nov 2026) */
  schemaWarnings: Array<DataWarning | string>;
  distinctTypes: Array<{ value: string | null; count: number; category: InfraCategory }>;
  refreshing: boolean;
}

export interface InfrastructureResponse {
  meta: DatasetMeta;
  data: InfraFeatureCollection;
}

export interface BasemapStyle {
  id: string;
  label: string;
  url: string;
  dark: boolean;
  attribution?: string;
  /**
   * Client-side restyling applied on top of the provider style. "cycling" mutes roads, buildings and
   * shop/amenity icons so the cycling layers stand out (designed for OpenMapTiles styles).
   * "topo" turns it into a hiking-map sheet with contours (day or night by `dark`).
   */
  variant?: 'cycling' | 'topo' | 'aerial' | 'raster';
  /**
   * Image tiles: photos for the variant "aerial", which keeps only the labels of the style, or a
   * finished map for "raster", which has names of its own.
   */
  imagery?: { url: string; minzoom: number; maxzoom: number; attribution: string };
  /** Id of the day basemap this one replaces in night mode; not offered as a separate choice. */
  nightOf?: string;
}

/** Elevation tiles (raster-dem) for hill shading and the optional 3D terrain. */
export interface TerrainConfig {
  /** Tile URL template with {z}/{x}/{y}. */
  url: string;
  encoding: 'terrarium' | 'mapbox';
  maxzoom: number;
  attribution: string;
}

export interface RoutingEngineInfo {
  id: string;
  label: string;
  description: string;
  attribution: string;
}

export interface AppConfig {
  basemaps: BasemapStyle[];
  defaultBasemap: string;
  /** null = hill shading and 3D terrain are off. */
  terrain: TerrainConfig | null;
  /** Traffic noise map (Brno, Lden 2022) as vector tiles under /api/noise/tiles. */
  noise: { available: boolean; attribution: string };
  /** Cycling overlay from OSM: one PMTiles archive under /api/cycle/tiles.pmtiles. */
  cycle: {
    available: boolean;
    /** False until the server has a verified archive. */
    ready: boolean;
    attribution: string;
    /** Date of the OSM data (ISO). */
    dataDate: string | null;
    bbox: [number, number, number, number] | null;
    maxzoom: number;
  };
  /** Weather and wind (MET Norway) under /api/weather. */
  weather: { available: boolean; attribution: string };
  traffic: { available: boolean; attribution: string };
  routing: {
    provider: string;
    available: boolean;
    description: string;
    attribution: string;
    engines: RoutingEngineInfo[];
    defaultEngine: string | null;
  };
  geocoding: { provider: string; available: boolean; attribution: string };
  /** Stairs finder (OSM via Overpass). */
  stairs: { available: boolean };
  /** The city data can be replaced by a GeoJSON file (DATA_IMPORT). */
  dataImport: boolean;
  infrastructureSource: string;
}

export type RideType = 'leisure' | 'urban' | 'ebike' | 'sport';
export type RoutePreference = 'max_paths' | 'min_roads' | 'min_climb' | 'shortest';

export interface RouteRequest {
  strictPaved?: boolean;
  waypoints: LngLat[];
  rideType: RideType;
  preference: RoutePreference;
  roundTrip?: boolean;
  /** Routing engine id (e.g. "brouter", "valhalla"); defaults to the server's default engine. */
  engine?: string;
  /**
   * Desired loop length (m). With roundTrip and a single waypoint (the start), the server plans
   * loops of about this length in several directions instead of a point-to-point route.
   */
  targetDistance?: number;
  /** Places a loop of `targetDistance` has to pass, in any order (at most MAX_VIA). */
  via?: LngLat[];
}
export const MAX_VIA = 10;

/** OSM tags of the ways a calculated route uses, as distance intervals along that route (metres). */
export interface OsmInterval {
  from: number;
  to: number;
  tags: Record<string, string>;
}

export type TurnKind =
  | 'left' | 'slight_left' | 'sharp_left' | 'keep_left'
  | 'right' | 'slight_right' | 'sharp_right' | 'keep_right'
  | 'uturn' | 'roundabout';

/** A place where the rider has to do something; everywhere else the way goes on. */
export interface RouteTurn {
  /** Index of the vertex in the coordinates of the route. */
  i: number;
  kind: TurnKind;
  /** Which exit of a roundabout. */
  exit?: number;
}

export interface RouteCandidate {
  id: string;
  /** Description of how the candidate was produced (e.g. engine parameters), Czech */
  variant: string;
  /** Language-neutral variant id (e.g. "brouter.pleasant", "loop.n") and alternative number, for translation */
  variantCode?: string;
  alternative?: number;
  /** For planned loops: the requested length (m) */
  targetDistance?: number;
  coordinates: LngLat[];
  /** Elevation profile samples (m), if the engine provided them */
  elevation: number[] | null;
  elevationInterval: number | null;
  distance: number;
  duration: number;
  provider: string;
  /** OSM way tags along the route (BRouter only); null when the engine does not report them. */
  osm?: OsmInterval[] | null;
  /** Turn instructions (BRouter only). */
  turns?: RouteTurn[] | null;
  /** Share of the route below 55 dB / at 65 dB and more (traffic noise); absent without noise data. */
  noise?: { quietShare: number; loudShare: number } | null;
}

export interface NoiseMeta {
  available: boolean;
  ready: boolean;
  lastRefreshed: string | null;
  refreshing: boolean;
  lastError: { message: string; at: string } | null;
}

export interface NoiseProfile {
  /** Metres of route per noise band id (see NOISE_BANDS in @bce/geo). */
  lengthByBand: Record<string, number>;
  quietShare: number;
  loudShare: number;
  runs: Array<{ coordinates: LngLat[]; band: string; length: number }>;
}

/** One forecast step (MET Norway locationforecast, compact). */
export interface WeatherStep {
  time: string;
  temperature: number | null;
  /** m/s, 10 m above ground */
  windSpeed: number | null;
  /** Degrees the wind blows FROM (0 = from the north). */
  windFrom: number | null;
  /** mm in the following hour */
  precipitation: number | null;
  /** MET symbol code, e.g. "partlycloudy_day", "rain" */
  symbol: string | null;
}

/** One day for a rider: only the hours from 6 to 21 in Brno count. */
export interface WeatherDay {
  /** YYYY-MM-DD in Brno. */
  date: string;
  low: number | null;
  high: number | null;
  /** Strongest wind, m/s */
  wind: number | null;
  /** mm in total */
  precipitation: number | null;
  symbol: string | null;
  /** The hours the day is summed up from; only for days with a forecast for every hour. */
  hours?: WeatherStep[];
}

export interface WeatherResponse {
  location: LngLat;
  updatedAt: string | null;
  /** Hourly steps starting with the current hour (up to 24). */
  hours: WeatherStep[];
  /** Today and the following days as far as the forecast goes (about 9). */
  days?: WeatherDay[];
  attribution: string;
}

/** Media type of loops sent one by one: a `LoopLine` of JSON per line, asked for in the Accept header. */
export const LOOP_STREAM = 'application/x-ndjson';
/** Every loop as soon as it is calculated, then the rest of the response; a stream without `done` was cut off. */
export type LoopLine = { candidate: RouteCandidate } | { done: Omit<RouteResponse, 'candidates'> };

export interface RouteResponse {
  provider: string;
  attribution: string;
  candidates: RouteCandidate[];
  warnings: string[];
}

export interface GeocodeResult {
  id: string;
  label: string;
  lat: number;
  lon: number;
  type: string;
  bbox?: [number, number, number, number];
}

export interface CycleTilesStatus {
  available: boolean;
  ready: boolean;
  dataDate: string | null;
  sizeBytes: number | null;
  lastChecked: string | null;
  refreshing: boolean;
  lastError: { message: string; at: string } | null;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  uptimeSeconds: number;
  version: string;
  dataset: { featureCount: number; lastRefreshed: string | null; lastError: string | null };
  routing: { provider: string; available: boolean };
  /** Cycling overlay archive (OSM). */
  cycleTiles: CycleTilesStatus;
  /** Process memory in MB (rss = what the container limit counts; heap = JS objects). */
  memory: { rssMb: number; heapUsedMb: number; heapTotalMb: number };
}

/** A staircase from OpenStreetMap (highway=steps), possibly joined from several connected flights. */
export interface Stair {
  /** "osm:123" or "osm:123+456" (joined flights); "tile:…" for map-tile fallback data. */
  id: string;
  /** OSM way ids (empty for tile data). */
  osmIds: number[];
  name: string | null;
  /** Ordered from one end to the other; `lines[0][0]` is the start of the chain. */
  lines: LngLat[][];
  length: number;
  /** Sum of `step_count` over all flights; null when no flight has it. */
  stepCount: number | null;
  /** Some flights lack `step_count`, so `stepCount` is a lower bound. */
  stepCountPartial: boolean;
  /** Estimated height drop (m) from the step count (~16 cm per step); null without a step count. */
  drop: number | null;
  /** Upper/lower end, known only from OSM `incline` (up/down); null when OSM does not say. */
  top: LngLat | null;
  bottom: LngLat | null;
  surface: string | null;
  /** Narrowest flight width (m). */
  width: number | null;
  handrail: boolean | null;
  lit: boolean | null;
  /** A ramp/wheel channel (ramp:bicycle, ramp:stroller, ramp=yes). */
  ramp: boolean | null;
  /** OSM `bicycle` tag of any flight that sets it (no beats yes). */
  bicycle: string | null;
  /** Indoor, in a tunnel/underpass, covered or below ground. */
  sheltered: boolean;
  /** access/foot = private or no. */
  restricted: boolean;
}

export interface StairsMeta {
  source: 'overpass' | 'none';
  /** Overpass endpoint that served the data. */
  sourceUrl: string | null;
  count: number;
  lastRefreshed: string | null;
  /** OSM data timestamp reported by Overpass. */
  osmTimestamp: string | null;
  lastError: { message: string; at: string } | null;
  refreshing: boolean;
  /** When the next automatic attempt runs after a failed first download (null when not scheduled). */
  nextRetryAt: string | null;
}

export interface StairsResponse {
  meta: StairsMeta;
  stairs: Stair[];
}

/** Live traffic (Waze reports published by the City of Brno), filtered for plausibility. */
export type TrafficIncidentKind = 'accident' | 'closure' | 'hazard';

export interface TrafficJam {
  id: string;
  /** Waze jam level 1–4 (light → heavy); 5 = standing / road closed. */
  level: number;
  /** km/h; null when unknown. */
  speed: number | null;
  /** Seconds of delay against free flow; null when unknown or closed. */
  delay: number | null;
  /** Metres. */
  length: number;
  street: string;
  /** When Waze published it (ISO). */
  at: string;
  coordinates: LngLat[];
}

export interface TrafficIncident {
  id: string;
  kind: TrafficIncidentKind;
  /** Waze subtype, e.g. HAZARD_ON_ROAD_OBJECT (may be empty). */
  subtype: string;
  street: string;
  at: string;
  position: LngLat;
}

export interface TrafficResponse {
  /** When the server last fetched the city feed (ISO). */
  updatedAt: string;
  jams: TrafficJam[];
  incidents: TrafficIncident[];
  /** Reports dropped as implausible, by reason (for the status line). */
  skipped: { local: number; noDelay: number; offRoad: number; duplicate: number };
  attribution: string;
}
