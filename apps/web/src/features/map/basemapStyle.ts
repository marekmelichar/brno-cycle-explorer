import type { ExpressionSpecification, Map as MlMap, LayerSpecification, StyleSpecification, TerrainSpecification } from 'maplibre-gl';
import { NOISE_BANDS } from '@bce/geo';
import type { BasemapStyle, TerrainConfig } from '@bce/shared';
import { applyAerialVariant, applyRasterVariant } from './aerialStyle';
import { addContourLayers } from './contours';
import { BUILT_UP_LAYER, CYCLING, applyCyclingVariant } from './cyclingStyle';
import { applyMapFont } from './mapFont';
import { TOPO, applyTopoVariant } from './topoStyle';

/**
 * The basemap layer our overlays go under: its first label layer, so street names stay on top.
 * Some styles (OpenFreeMap Dark) start with water names below all roads and buildings; overlays put
 * there would be covered by them, so the first label above the roads is used instead.
 */
export function overlayAnchor(layers: LayerSpecification[]): string | undefined {
  const first = layers.findIndex((l) => l.type === 'symbol');
  const isRoad = (l: LayerSpecification) => l.type === 'line' && l['source-layer'] === 'transportation';
  if (first < 0 || layers.slice(0, first).some(isRoad) || !layers.some(isRoad)) return layers[first]?.id;
  const lastRoad = layers.map(isRoad).lastIndexOf(true);
  return layers.find((l, i) => i > lastRoad && l.type === 'symbol')?.id;
}

/** Liberty compares the length of road numbers also on roads without one: a warning in the console for each sign layer. */
export function guardShields(style: StyleSpecification): StyleSpecification {
  if (!JSON.stringify(style.layers).includes('["get","ref_length"]')) return style;
  const layers = style.layers.map((l) => {
    const f = 'filter' in l ? (l.filter as unknown[] | undefined) : undefined;
    return f?.[0] === 'all' && JSON.stringify(f).includes('["get","ref_length"]') ? ({ ...l, filter: ['all', ['has', 'ref_length'], ...f.slice(1)] } as LayerSpecification) : l;
  });
  return { ...style, layers };
}

export function styleForBasemap(raw: StyleSpecification, basemap: BasemapStyle): StyleSpecification {
  const style = guardShields(raw);
  if (!basemap.variant) return style;
  if (basemap.variant === 'aerial') return basemap.imagery ? applyMapFont(applyAerialVariant(style, basemap.imagery)) : style;
  if (basemap.variant === 'raster') return basemap.imagery ? applyRasterVariant(style, basemap.imagery) : style;
  return applyMapFont((basemap.variant === 'topo' ? applyTopoVariant : applyCyclingVariant)(style, basemap.dark));
}

/**
 * Halo in the colour of the paper for the lines of the city layer, on sheets drawn by us; null =
 * the default dark casing, which would muddy the dashed colours there.
 */
export function lineHalo(basemap: BasemapStyle | null | undefined): string | null {
  return basemap?.variant === 'topo' || basemap?.variant === 'cycling' ? (basemap.variant === 'topo' ? TOPO : CYCLING)[basemap.dark ? 'night' : 'day'].halo : null;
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
 * Our own sheets also get contour lines, above the shading; on the cycling one they are quiet and
 * hidden in the built-up area.
 */
export function addTerrainLayers(map: MlMap, t: TerrainConfig, dark: boolean, sheet?: BasemapStyle['variant']) {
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
  const labels = overlayAnchor(map.getStyle().layers);
  if (sheet === 'topo') addContourLayers(map, t, TOPO[dark ? 'night' : 'day'], 1, before, labels);
  if (sheet === 'cycling') addContourLayers(map, t, CYCLING[dark ? 'night' : 'day'], 0.6, map.getLayer(BUILT_UP_LAYER) ? BUILT_UP_LAYER : before, labels);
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
