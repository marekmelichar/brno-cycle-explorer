import type { ExpressionSpecification, Map as MlMap, LayerSpecification, StyleSpecification, TerrainSpecification } from 'maplibre-gl';
import { NOISE_BANDS } from '@bce/geo';
import type { BasemapStyle, TerrainConfig } from '@bce/shared';

/**
 * "Cycling" restyling of an OpenMapTiles style (OpenFreeMap Liberty and friends).
 *
 * Goal: the base map steps back so the cycling layers carry the colour. Roads become neutral
 * white/grey (no orange motorways competing with the orange lane category), greens and water stay
 * but are softened, buildings and land use go quiet, and shop/amenity icons are thinned out.
 * Matching is by source-layer and layer id, so unknown layers are left untouched.
 */
const PAPER = '#f4f2ed';
const CASING = '#d3cdc3';
const MINOR_CASING = '#e0dbd2';
const RAIL = '#c4bfb7';

type Paint = Record<string, unknown>;

function restyle(layer: LayerSpecification): LayerSpecification | null {
  const id = layer.id;
  const sl = 'source-layer' in layer ? layer['source-layer'] : undefined;
  const paint = (p: Paint) => ({ ...layer, paint: { ...(layer.paint as Paint), ...p } }) as LayerSpecification;
  const hide = () => ({ ...layer, layout: { ...(layer.layout as Paint), visibility: 'none' } }) as LayerSpecification;

  if (layer.type === 'background') return paint({ 'background-color': PAPER });

  if (layer.type === 'fill') {
    if (sl === 'park') return paint({ 'fill-color': '#dbe8d1', 'fill-opacity': 0.75 });
    if (sl === 'landcover') {
      if (/wood|forest/.test(id)) return paint({ 'fill-color': '#d3e2c7', 'fill-opacity': 0.7 });
      if (/grass/.test(id)) return paint({ 'fill-color': '#e1ebd7', 'fill-opacity': 0.7 });
      return layer;
    }
    if (sl === 'landuse') {
      if (/residential/.test(id)) return paint({ 'fill-color': '#ebe8e2', 'fill-opacity': 0.55 });
      return paint({ 'fill-color': '#e9e5dd', 'fill-opacity': 0.55 });
    }
    if (sl === 'water') return paint({ 'fill-color': '#bad5e6' });
    if (sl === 'building') return paint({ 'fill-color': '#e5e0d8', 'fill-outline-color': '#d6d0c6', 'fill-opacity': 0.9 });
    return layer;
  }

  if (layer.type === 'fill-extrusion') return hide();

  if (layer.type === 'line') {
    if (sl === 'park') return hide();
    if (sl === 'waterway') return paint({ 'line-color': '#a7c8de' });
    if (sl === 'transportation') {
      if (/rail/.test(id)) return paint({ 'line-color': RAIL });
      if (/path_pedestrian/.test(id)) return paint({ 'line-color': '#cbc4b8', 'line-opacity': 0.75 });
      const minor = /minor|service_track|street|link/.test(id);
      if (/casing/.test(id)) return paint({ 'line-color': minor ? MINOR_CASING : CASING });
      if (/motorway|trunk|primary|secondary|tertiary/.test(id)) return paint({ 'line-color': '#ffffff' });
      if (minor) return paint({ 'line-color': '#fdfcfa' });
      return layer;
    }
    return layer;
  }

  if (layer.type === 'symbol') {
    if (sl === 'transportation' && /one_way|oneway/.test(id)) return hide();
    if (sl === 'poi') {
      // keep transit stops and the most important places (rank 1); hide the shop/amenity clutter
      if (/transit|r1$/.test(id)) return paint({ 'icon-opacity': 0.75, 'text-color': '#6b655d' });
      return hide();
    }
    if (sl === 'transportation_name') return paint({ 'text-color': '#5f5952', 'text-halo-color': '#ffffff' });
    return layer;
  }

  return layer;
}

export function applyCyclingVariant(style: StyleSpecification): StyleSpecification {
  return { ...style, layers: style.layers.map((l) => restyle(l) ?? l) };
}

export function styleForBasemap(style: StyleSpecification, basemap: BasemapStyle, game = false): StyleSpecification {
  if (game) return applyGameVariant(style);
  return basemap.variant === 'cycling' ? applyCyclingVariant(style) : style;
}

// ---------------------------------------------------------------------------------------------
// Game look ("herní mapa"): an illustrated overworld map. Parchment land, saturated meadows and
// forests, bright water, warm sandy roads with brown edges and brown hand-lettered-looking labels.
// Works on any OpenMapTiles style (Liberty, Positron, Dark) because it repaints by source-layer;
// the cycling network keeps its category colours on top, discovered stretches glowing.

export const GAME_COLORS = {
  land: '#efe2bb',
  park: '#a9d673',
  forest: '#6aad48',
  grass: '#c2e38e',
  residential: '#e8d3a2',
  landuse: '#e4d3a6',
  water: '#46a5df',
  waterLine: '#3b95cf',
  building: '#d6b68a',
  buildingEdge: '#9c7a4b',
  road: '#fff6dc',
  roadCasing: '#a8875a',
  minorRoad: '#fbf0d2',
  minorCasing: '#cdb183',
  rail: '#7d5f40',
  footway: '#bf9c62',
  text: '#4a3520',
  halo: '#fff4d6',
  /** Undiscovered cycling infrastructure ("fog"). */
  fog: '#8f8676',
} as const;

function restyleGame(layer: LayerSpecification): LayerSpecification {
  const id = layer.id;
  const sl = 'source-layer' in layer ? layer['source-layer'] : undefined;
  const paint = (p: Paint) => ({ ...layer, paint: { ...(layer.paint as Paint), ...p } }) as LayerSpecification;
  const hide = () => ({ ...layer, layout: { ...(layer.layout as Paint), visibility: 'none' } }) as LayerSpecification;
  const G = GAME_COLORS;

  if (layer.type === 'background') return paint({ 'background-color': G.land });
  if (layer.type === 'fill') {
    if (sl === 'park') return paint({ 'fill-color': G.park, 'fill-opacity': 0.9, 'fill-outline-color': G.forest });
    if (sl === 'landcover') {
      if (/wood|forest/.test(id)) return paint({ 'fill-color': G.forest, 'fill-opacity': 0.85 });
      if (/grass|farmland|scrub/.test(id)) return paint({ 'fill-color': G.grass, 'fill-opacity': 0.8 });
      if (/sand/.test(id)) return paint({ 'fill-color': '#f2d98c', 'fill-opacity': 0.8 });
      return paint({ 'fill-color': G.grass, 'fill-opacity': 0.6 });
    }
    if (sl === 'landuse') return paint({ 'fill-color': /residential/.test(id) ? G.residential : G.landuse, 'fill-opacity': 0.6 });
    if (sl === 'water') return paint({ 'fill-color': G.water, 'fill-opacity': 1 });
    if (sl === 'building') return paint({ 'fill-color': G.building, 'fill-outline-color': G.buildingEdge, 'fill-opacity': 0.95 });
    if (sl === 'aeroway') return paint({ 'fill-color': '#e2cf9c' });
    return layer;
  }
  if (layer.type === 'fill-extrusion') return hide();
  if (layer.type === 'line') {
    if (sl === 'park') return hide();
    if (sl === 'waterway') return paint({ 'line-color': G.waterLine });
    if (sl === 'boundary') return paint({ 'line-color': '#9c6b8a', 'line-opacity': 0.6 });
    if (sl === 'transportation') {
      if (/rail/.test(id)) return paint({ 'line-color': G.rail });
      if (/path_pedestrian/.test(id)) return paint({ 'line-color': G.footway, 'line-opacity': 0.8 });
      const minor = /minor|service_track|street|link/.test(id);
      if (/casing/.test(id)) return paint({ 'line-color': minor ? G.minorCasing : G.roadCasing });
      if (/motorway|trunk|primary|secondary|tertiary/.test(id)) return paint({ 'line-color': G.road });
      if (minor) return paint({ 'line-color': G.minorRoad });
      return layer;
    }
    return layer;
  }
  if (layer.type === 'symbol') {
    if (sl === 'transportation' && /one_way|oneway/.test(id)) return hide();
    if (sl === 'poi') return /transit|r1$/.test(id) ? paint({ 'icon-opacity': 0.8, 'text-color': G.text, 'text-halo-color': G.halo }) : hide();
    if (sl === 'water_name') return paint({ 'text-color': '#1d5f8c', 'text-halo-color': 'rgba(255,255,255,0.7)' });
    return paint({ 'text-color': G.text, 'text-halo-color': G.halo, 'text-halo-width': 1.6 });
  }
  if (layer.type === 'hillshade') return layer;
  return layer;
}

export function applyGameVariant(style: StyleSpecification): StyleSpecification {
  return { ...style, layers: style.layers.map(restyleGame) };
}

// ---------------------------------------------------------------------------------------------
// Terrain: hill shading (always cheap, 2D) and optional 3D terrain mesh.
// Separate sources for the two, as MapLibre recommends (different tile sizes / caching).

export const DEM_HILLSHADE_SOURCE = 'bce-dem-hillshade';
export const DEM_TERRAIN_SOURCE = 'bce-dem-terrain';
export const HILLSHADE_LAYER = 'bce-hillshade';
export const TERRAIN_EXAGGERATION = 1.5;
export const TERRAIN_PITCH = 60;

/**
 * The 3D mesh uses tileSize 512: one 256 px DEM tile covers a 512 px area, so it needs ~4× fewer
 * requests (a tilted view reaches far to the horizon). Relief shading keeps full detail.
 */
function demSource(t: TerrainConfig, tileSize: 256 | 512) {
  return { type: 'raster-dem' as const, tiles: [t.url], tileSize, maxzoom: t.maxzoom, encoding: t.encoding, attribution: t.attribution };
}

/**
 * Adds the DEM sources and the hillshade layer to the current style. The layer goes below roads and
 * buildings, so relief shades the land but never greys out streets or the cycling overlays.
 */
export function addTerrainLayers(map: MlMap, t: TerrainConfig, dark: boolean) {
  if (!map.getSource(DEM_HILLSHADE_SOURCE)) map.addSource(DEM_HILLSHADE_SOURCE, demSource(t, 256));
  if (!map.getSource(DEM_TERRAIN_SOURCE)) map.addSource(DEM_TERRAIN_SOURCE, demSource(t, 512));
  if (map.getLayer(HILLSHADE_LAYER)) return;
  const before = belowRoads(map);
  map.addLayer(
    {
      id: HILLSHADE_LAYER,
      type: 'hillshade',
      source: DEM_HILLSHADE_SOURCE,
      paint: dark
        ? {
            'hillshade-shadow-color': 'rgba(0,0,0,0.55)',
            'hillshade-highlight-color': 'rgba(120,140,170,0.18)',
            'hillshade-accent-color': 'rgba(0,0,0,0.3)',
            'hillshade-exaggeration': 0.45,
          }
        : {
            'hillshade-shadow-color': 'rgba(70,58,44,0.42)',
            'hillshade-highlight-color': 'rgba(255,255,255,0.35)',
            'hillshade-accent-color': 'rgba(70,58,44,0.25)',
            'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 15, 0.35, 18, 0.2],
          },
    },
    before,
  );
}

/** First layer of the base map that draws roads, buildings or labels: overlays of the ground go below it. */
function belowRoads(map: MlMap): string | undefined {
  return map.getStyle().layers.find((l) => {
    const sl = 'source-layer' in l ? l['source-layer'] : undefined;
    return sl === 'transportation' || sl === 'building' || l.type === 'symbol';
  })?.id;
}

// ---------------------------------------------------------------------------------------------
// Traffic noise (vector tiles from our API, layer "noise", property "band").

export const NOISE_SOURCE = 'bce-noise';
export const NOISE_LAYER = 'bce-noise-fill';
/** Below this zoom the noise map would be a blur of tiny polygons (and heavy): hidden. */
export const NOISE_MIN_ZOOM = 11;

export function addNoiseLayer(map: MlMap, attribution: string, dark: boolean) {
  if (!map.getSource(NOISE_SOURCE)) {
    map.addSource(NOISE_SOURCE, {
      type: 'vector',
      tiles: [`${location.origin}/api/noise/tiles/{z}/{x}/{y}.pbf`],
      minzoom: NOISE_MIN_ZOOM,
      maxzoom: 14,
      attribution,
    });
  }
  if (map.getLayer(NOISE_LAYER)) return;
  map.addLayer(
    {
      id: NOISE_LAYER,
      type: 'fill',
      source: NOISE_SOURCE,
      'source-layer': 'noise',
      minzoom: NOISE_MIN_ZOOM,
      layout: { visibility: 'none' },
      paint: {
        'fill-color': ['match', ['get', 'band'], ...NOISE_BANDS.flatMap((b) => [b.id, b.color]), '#888888'] as unknown as ExpressionSpecification,
        'fill-opacity': dark ? 0.42 : 0.36,
        'fill-antialias': false,
      },
    },
    belowRoads(map),
  );
}

export function terrainSpec(): TerrainSpecification {
  return { source: DEM_TERRAIN_SOURCE, exaggeration: TERRAIN_EXAGGERATION };
}

// ---------------------------------------------------------------------------------------------
// Live traffic (our /api/traffic, from the city's Waze feeds). Like every overlay, both layers go
// below the basemap's first label, so street names stay readable. Jams are added before the cycling
// overlays (they lie under them), incident dots after them (on top of the cycling lines).

export const TRAFFIC_JAMS_SOURCE = 'bce-traffic-jams';
export const TRAFFIC_JAMS_LAYER = 'bce-traffic-jams';
export const TRAFFIC_INCIDENTS_SOURCE = 'bce-traffic-incidents';
export const TRAFFIC_INCIDENTS_LAYER = 'bce-traffic-incidents';

/** Jam level → colour (Waze levels: 1–2 slow, 3 heavy, 4 very heavy, 5 standing / closed). */
export const TRAFFIC_LEVEL_COLORS: Array<[number, string]> = [
  [2, '#f59e0b'],
  [3, '#ea580c'],
  [4, '#dc2626'],
  [5, '#7f1d1d'],
];
export const TRAFFIC_KIND_COLORS: Record<'accident' | 'closure' | 'hazard', string> = {
  accident: '#dc2626',
  closure: '#2563eb', // distinct from the red/orange jams and the purple cycling categories; readable on dark too
  hazard: '#f59e0b',
};

const emptyFc = { type: 'FeatureCollection' as const, features: [] };

const firstLabel = (map: MlMap) => map.getStyle().layers.find((l) => l.type === 'symbol' && !l.id.startsWith('bce-'))?.id;

export function addTrafficJamLayer(map: MlMap, attribution: string) {
  if (!map.getSource(TRAFFIC_JAMS_SOURCE)) map.addSource(TRAFFIC_JAMS_SOURCE, { type: 'geojson', data: emptyFc, attribution });
  if (map.getLayer(TRAFFIC_JAMS_LAYER)) return;
  map.addLayer({
    id: TRAFFIC_JAMS_LAYER,
    type: 'line',
    source: TRAFFIC_JAMS_SOURCE,
    layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['step', ['get', 'level'], TRAFFIC_LEVEL_COLORS[0][1], ...TRAFFIC_LEVEL_COLORS.slice(1).flat()] as unknown as ExpressionSpecification,
      // a wide, soft, translucent band: reads as "the road is congested" behind the crisp cycling
      // lines, which use the same orange/red hues for lanes
      'line-width': ['interpolate', ['linear'], ['zoom'], 11, 7, 14, 14, 17, 28],
      'line-blur': ['interpolate', ['linear'], ['zoom'], 11, 2, 15, 5, 17, 9],
      'line-opacity': 0.4,
    },
  }, firstLabel(map));
}

export function addTrafficIncidentLayer(map: MlMap) {
  if (!map.getSource(TRAFFIC_INCIDENTS_SOURCE)) map.addSource(TRAFFIC_INCIDENTS_SOURCE, { type: 'geojson', data: emptyFc });
  if (map.getLayer(TRAFFIC_INCIDENTS_LAYER)) return;
  map.addLayer({
    id: TRAFFIC_INCIDENTS_LAYER,
    type: 'circle',
    source: TRAFFIC_INCIDENTS_SOURCE,
    layout: { visibility: 'none' },
    paint: {
      'circle-color': ['match', ['get', 'kind'], ...Object.entries(TRAFFIC_KIND_COLORS).flat(), '#888888'] as unknown as ExpressionSpecification,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 4.5, 16, 8],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  }, firstLabel(map));
}
