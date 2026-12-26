import maplibregl, { type ExpressionSpecification, type FilterSpecification, type LineLayerSpecification, type Map as MlMap, type RequestParameters } from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import { SURFACE_CLASSES, type SurfaceClass } from '@bce/geo';
import type { AppConfig } from '@bce/shared';
import { CONTOUR_LABEL_LAYER } from './contours';
import { CYCLING, WAY_DASH } from './cyclingStyle';
import { FONT_SCALE, labelFonts } from './mapFont';

/**
 * Cycling overlay from OpenStreetMap: marked routes, surface of ways, stops, bike spots and trails. All of
 * it comes from one PMTiles archive on our own API, read by HTTP ranges (tiles/CycleProfile.java
 * defines the layers). The source is added only when one of the layers is on, so nothing is
 * requested before that.
 */
export const CYCLE_SOURCE = 'bce-cycle';
export const CYCLE_ROUTES_LAYER = 'bce-cycle-routes';
export const CYCLE_ROUTES_CASING = 'bce-cycle-routes-casing';
/** MTB circuits: not signed routes to follow by numbers, so a thin dashed line with the name. */
export const CYCLE_MTB_LAYER = 'bce-cycle-mtb';
export const CYCLE_MTB_NAMES_LAYER = 'bce-cycle-mtb-names';
/**
 * Tracks and paths between zoom 12.3 and 14, where the tiles of the basemap have next to none yet. Drawn
 * only with another layer of this overlay on: alone they are not worth loading its tiles.
 */
export const FAR_WAY_LAYERS = { paved: 'bce-cycle-far-paved', other: 'bce-cycle-far-other' } as const;
const FAR_WAYS_MAX_ZOOM = 14;
export const CYCLE_REFS_LAYER = 'bce-cycle-refs';
export const CYCLE_POI_LAYER = 'bce-cycle-poi';
export const CYCLE_SPOTS_LAYER = 'bce-cycle-spots';
export const CYCLE_TRAIL_NAMES_LAYER = 'bce-cycle-trail-names';
export const surfaceLayerId = (c: SurfaceClass) => `bce-cycle-surface-${c}`;
export const SURFACE_LAYER_IDS = SURFACE_CLASSES.map(surfaceLayerId);
/** Below these zooms the tiles hold no such features. */
export const SURFACE_MIN_ZOOM = 11;
export const POI_MIN_ZOOM = 13;
export const TRAIL_MIN_ZOOM = 10;
export const SPOT_MIN_ZOOM = 9;
const SOURCE_MIN_ZOOM = 7;

export const CYCLE_POI_TYPES = ['water', 'restaurant', 'cafe', 'pub', 'bike_shop', 'repair', 'parking', 'station'] as const;
export type CyclePoiType = (typeof CYCLE_POI_TYPES)[number];
/** Places to ride for fun; every type is told apart in the tile build. */
export const SPOT_TYPES = ['pumptrack', 'dirt', 'skatepark', 'bike_area'] as const;
export type SpotType = (typeof SPOT_TYPES)[number];
export const isSpot = (type: string): type is SpotType => (SPOT_TYPES as readonly string[]).includes(type);

/** Difficulty by mtb:scale: S0–S1, S2, S3 and more. */
export const TRAIL_LEVELS = ['easy', 'medium', 'hard'] as const;
export type TrailLevel = (typeof TRAIL_LEVELS)[number];
export const trailLayerId = (l: TrailLevel) => `bce-cycle-trail-${l}`;
export const TRAIL_LAYER_IDS = TRAIL_LEVELS.map(trailLayerId);
/** Checked like CYCLE_COLORS; the harder, the more broken the line, so colour is not the only sign. */
export const TRAIL_COLORS: Record<'light' | 'dark', Record<TrailLevel, string>> = {
  light: { easy: '#004444', medium: '#993300', hard: '#440011' },
  dark: { easy: '#668866', medium: '#bbaa77', hard: '#eebb33' },
};
export const TRAIL_DASH: Record<TrailLevel, [number, number] | null> = { easy: null, medium: [4, 1], hard: [1.6, 0.8] };
export const TRAIL_WIDTH = 3;

/**
 * Colours for light and dark basemaps, picked for distance from the infrastructure categories also
 * under simulated colour blindness (test/cycleLayers.test.ts). Colour is never the only sign:
 * routes are a wide band with numbers, MTB circuits thin and dashed, surface classes differ in dash pattern.
 */
export const CYCLE_COLORS: Record<'light' | 'dark', Record<'route' | SurfaceClass, string>> = {
  light: { route: '#774477', paved: '#111166', gravel: '#661100', rough: '#000000', unknown: '#556055' },
  dark: { route: '#cc33aa', paved: '#ffffff', gravel: '#ffddaa', rough: '#aaff00', unknown: '#7a8a80' },
};
export const SURFACE_DASH: Record<SurfaceClass, [number, number] | null> = { paved: null, gravel: [3, 1.4], rough: [1, 1], unknown: [0.6, 3] };
export const SURFACE_WIDTH: Record<SurfaceClass, number> = { paved: 2.4, gravel: 2.6, rough: 3, unknown: 1.6 };

/** Icons (Material Icons, 24×24), shared by the map, the filter and the detail panel. */
export const POI_ICONS: Record<CyclePoiType | SpotType, string> = {
  pumptrack: 'M1 19v-3c3 0 3.2-7 5.5-7S9 14 12 14s3.2-5 5.5-5 2.5 7 5.5 7v3z',
  dirt: 'M1 19v-3c5 0 7-3 8-9h1v12zM23 19v-3c-5 0-7-3-8-9h-1v12z',
  bike_area: 'M14.4 6 14 4H5v17h2v-7h5.6l.4 2h7V6z',
  skatepark: 'M13 3c0-1.1.9-2 2-2s2 .9 2 2-.9 2-2 2-2-.9-2-2M7.25 22.5c-.41 0-.75.34-.75.75s.34.75.75.75.75-.34.75-.75-.34-.75-.75-.75m8.5 0c-.41 0-.75.34-.75.75s.34.75.75.75.75-.34.75-.75-.34-.75-.75-.75m3.49-3.5c-.24 0-.45.11-.59.3-.55.73-1.42 1.2-2.4 1.2H16v-6l-4.32-2.67 1.8-2.89C14.63 10.78 16.68 12 19 12v-2c-1.85 0-3.44-1.12-4.13-2.72l-.52-1.21C14.16 5.64 13.61 5 12.7 5H7L4.5 9l1.7 1.06L8.1 7h2.35l-2.4 3.84c-.31.5-.39 1.11-.21 1.67l1.34 4.15-3.12 3.76c-.7-.16-1.3-.57-1.71-1.12-.14-.19-.36-.3-.6-.3-.44 0-.75.36-.75.75 0 .15.05.31.15.45.82 1.1 2.13 1.8 3.6 1.8h9.5c1.47 0 2.78-.7 3.6-1.8.1-.14.15-.3.15-.45 0-.39-.32-.75-.76-.75M14 20.5H8.6l2.9-3.5-1-3.3 3.5 2.2z',
  water: 'M12 2c-5.33 4.55-8 8.48-8 11.8 0 4.98 3.8 8.2 8 8.2s8-3.22 8-8.2c0-3.32-2.67-7.25-8-11.8M7.83 14c.37 0 .67.26.74.62.41 2.22 2.28 2.98 3.64 2.87.43-.02.79.32.79.75 0 .4-.32.73-.72.75-2.13.13-4.62-1.09-5.19-4.12-.08-.45.28-.87.74-.87',
  restaurant: 'M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4',
  cafe: 'M20 3H4v10c0 2.21 1.79 4 4 4h6c2.21 0 4-1.79 4-4v-3h2c1.11 0 2-.9 2-2V5c0-1.11-.89-2-2-2m0 5h-2V5h2zM4 19h16v2H4z',
  pub: 'M19 9h-1.56c.35-.59.56-1.27.56-2 0-2.21-1.79-4-4-4-.34 0-.66.05-.98.13-.82-.68-1.86-1.11-3.02-1.11-1.89 0-3.51 1.11-4.27 2.71C4.15 5.26 3 6.74 3 8.5c0 1.86 1.28 3.41 3 3.86V21h11v-2h2c1.1 0 2-.9 2-2v-6c0-1.1-.9-2-2-2M7 10.5c-1.1 0-2-.9-2-2 0-.85.55-1.6 1.37-1.88l.8-.27.36-.76C8 4.62 8.94 4.02 10 4.02c.79 0 1.39.35 1.74.65l.78.65S13.16 5 13.99 5c1.1 0 2 .9 2 2h-3C9.67 7 9.15 10.5 7 10.5M19 17h-2v-6h2z',
  bike_shop: 'm18.18 10-1.7-4.68C16.19 4.53 15.44 4 14.6 4H12v2h2.6l1.46 4h-4.81l-.36-1H12V7H7v2h1.75l1.82 5H9.9c-.44-2.23-2.31-3.88-4.65-3.99C2.45 9.87 0 12.2 0 15s2.2 5 5 5c2.46 0 4.45-1.69 4.9-4h4.2c.44 2.23 2.31 3.88 4.65 3.99 2.8.13 5.25-2.19 5.25-5 0-2.8-2.2-5-5-5h-.82zM7.82 16c-.4 1.17-1.49 2-2.82 2-1.68 0-3-1.32-3-3s1.32-3 3-3c1.33 0 2.42.83 2.82 2H5v2zm6.28-2h-1.4l-.73-2H15c-.44.58-.76 1.25-.9 2m4.9 4c-1.68 0-3-1.32-3-3 0-.93.41-1.73 1.05-2.28l.96 2.64 1.88-.68-.97-2.67c.03 0 .06-.01.09-.01 1.68 0 3 1.32 3 3s-1.33 3-3.01 3',
  repair: 'm22.7 19-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4',
  parking: 'M13 3H6v18h4v-6h3c3.31 0 6-2.69 6-6s-2.69-6-6-6m.2 8H10V7h3.2c1.1 0 2 .9 2 2s-.9 2-2 2',
  station: 'M12 2c-4 0-8 .5-8 4v9.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V6c0-3.5-3.58-4-8-4M7.5 17c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17m3.5-7H6V6h5zm2 0V6h5v4zm3.5 7c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5',
};

// ---------- pmtiles:// protocol ----------

let protocol = new Protocol();
let registered = false;

function registerProtocol() {
  if (registered) return;
  registered = true;
  maplibregl.addProtocol('pmtiles', async (params: RequestParameters, abort: AbortController) => {
    try {
      return await protocol.tile(params, abort);
    } catch (e) {
      // the library remembers a failed header request for good: start afresh, so a retry can succeed
      if (!abort.signal.aborted) protocol = new Protocol();
      throw e;
    }
  });
}

/** Asks again for tiles that failed. */
export function retryCycleTiles(map: MlMap) {
  if (map.getSource(CYCLE_SOURCE)) map.refreshTiles(CYCLE_SOURCE);
}

// ---------- layers ----------

export interface CycleVisibility {
  routes: boolean;
  surface: boolean;
  poi: boolean;
  poiTypes: Partial<Record<CyclePoiType, boolean>>;
  spots: boolean;
  trails: boolean;
}

/** Types shown by the filter; a type the saved settings do not know yet counts as on. */
export const activePoiTypes = (v: CycleVisibility['poiTypes']) => CYCLE_POI_TYPES.filter((t) => v[t] !== false);

export const poiFilter = (v: CycleVisibility['poiTypes']): FilterSpecification => ['in', ['get', 'type'], ['literal', activePoiTypes(v)]];

/** Badge with the icon, drawn at pixelRatio 2 (26 css px): round for a stop, square for a bike spot. */
function poiImage(type: CyclePoiType | SpotType, dark: boolean): ImageData {
  const size = 52;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const [fill, ink] = dark ? ['#eef1ea', '#1d2120'] : ['#1b2420', '#fbfbf8'];
  ctx.beginPath();
  if (isSpot(type)) ctx.roundRect(4, 4, size - 8, size - 8, 4);
  else ctx.arc(size / 2, size / 2, size / 2 - 3, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = ink;
  ctx.stroke();
  const scale = 1.25;
  ctx.translate(size / 2 - 12 * scale, size / 2 - 12 * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = ink;
  ctx.fill(new Path2D(POI_ICONS[type]));
  return ctx.getImageData(0, 0, size, size);
}

/** EuroVelo and national routes (EV4, 1, 5A, 5082) are drawn wide, local ones (X101, B22) thin. */
const NATIONAL_ROUTE: ExpressionSpecification = ['in', ['slice', ['coalesce', ['get', 'ref'], '-'], 0, 1], 'E123456789'];
const wideNarrow = (wide: number, narrow: number): ExpressionSpecification => ['case', NATIONAL_ROUTE, wide, narrow];
const routeWidth: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 8, wideNarrow(2, 1), 12, wideNarrow(4.5, 2.5), 14, wideNarrow(7.5, 4.5), 17, wideNarrow(16, 10)];

const routeCasingWidth: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 8, wideNarrow(3, 2), 12, wideNarrow(6.5, 4), 14, wideNarrow(10, 6.5), 17, wideNarrow(19, 12)];

/** A way with at least one cycle route; the rest of the layer belongs to MTB routes only. */
const SIGNED: ExpressionSpecification = ['in', '"route":"bicycle"', ['coalesce', ['get', 'routes'], '']];
export const MTB_DASH: [number, number] = [2.4, 1.2];
export const MTB_WIDTH = 2.4;

/**
 * The route colour as it looks laid softly over the paper, but opaque: a translucent line gets dark
 * blots at joints, in hairpins and where two ways run side by side.
 */
export const softRoute = (dark: boolean): string => mix(CYCLE_COLORS[dark ? 'dark' : 'light'].route, dark ? '#1b1d1f' : '#f6f5f0', dark ? 0.7 : 0.9);
function mix(a: string, b: string, share: number): string {
  const at = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(at(a, i) * share + at(b, i) * (1 - share)).toString(16).padStart(2, '0')).join('')}`;
}

const PLATE_IMAGE = 'bce-plate';
/** Yellow Czech cycle-route sign; the middle stretches to the length of the numbers. */
function plateImage() {
  const [w, h] = [40, 32];
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.beginPath();
  ctx.roundRect(1.5, 1.5, w - 3, h - 3, 5);
  ctx.fillStyle = '#ffd21f';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#14140f';
  ctx.stroke();
  return ctx.getImageData(0, 0, w, h);
}

const byZoom = (w: number): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], 11, w * 0.5, 14, w, 17, w * 2.2];

function addCycleLayers(map: MlMap, cfg: AppConfig['cycle'], dark: boolean) {
  registerProtocol();
  // explicit tiles, zooms and bounds instead of a TileJSON url: with the server down, tiles fail one
  // by one (and can be retried) and nothing is requested outside the covered area
  map.addSource(CYCLE_SOURCE, {
    type: 'vector',
    tiles: [`pmtiles://${location.origin}/api/cycle/tiles.pmtiles/{z}/{x}/{y}`],
    minzoom: SOURCE_MIN_ZOOM,
    maxzoom: cfg.maxzoom,
    ...(cfg.bbox ? { bounds: cfg.bbox } : {}),
    attribution: cfg.attribution,
  });
  const colors = CYCLE_COLORS[dark ? 'dark' : 'light'];
  // lines go under all our other overlays; numbers and stops above the infrastructure, under the route
  const underAll = map.getLayer('bce-infra-casing') ? 'bce-infra-casing' : undefined;
  const underRoute = map.getLayer('bce-route-casing') ? 'bce-route-casing' : undefined;

  for (const [kind, id] of Object.entries(FAR_WAY_LAYERS))
    map.addLayer(
      {
        id,
        type: 'line',
        source: CYCLE_SOURCE,
        'source-layer': 'cycle_ways',
        minzoom: 12.3,
        maxzoom: FAR_WAYS_MAX_ZOOM,
        filter: ['all', ['in', ['get', 'highway'], ['literal', ['track', 'path', 'bridleway']]], [kind === 'paved' ? '==' : '!=', ['get', 'class'], 'paved']],
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: { 'line-color': CYCLING[dark ? 'night' : 'day'].path, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.7, 14, 1.6], ...(kind === 'other' ? { 'line-dasharray': WAY_DASH } : {}) },
      },
      underAll,
    );
  const routeLine = (id: string, signed: boolean, paint: LineLayerSpecification['paint']): LineLayerSpecification => ({
    id,
    type: 'line',
    source: CYCLE_SOURCE,
    'source-layer': 'cycle_routes',
    filter: signed ? SIGNED : ['!', SIGNED],
    layout: { visibility: 'none', 'line-cap': signed ? 'round' : 'butt', 'line-join': 'round' },
    paint,
  });
  map.addLayer(routeLine(CYCLE_MTB_LAYER, false, { 'line-color': colors.route, 'line-width': byZoom(MTB_WIDTH), 'line-dasharray': MTB_DASH }), underAll);
  map.addLayer(routeLine(CYCLE_ROUTES_CASING, true, { 'line-color': dark ? '#141517' : '#ffffff', 'line-width': routeCasingWidth }), underAll);
  map.addLayer(routeLine(CYCLE_ROUTES_LAYER, true, { 'line-color': softRoute(dark), 'line-width': routeWidth }), underAll);
  for (const c of SURFACE_CLASSES) {
    const dash = SURFACE_DASH[c];
    const layer: LineLayerSpecification = {
      id: surfaceLayerId(c),
      type: 'line',
      source: CYCLE_SOURCE,
      'source-layer': 'cycle_ways',
      minzoom: SURFACE_MIN_ZOOM,
      filter: ['==', ['get', 'class'], c],
      layout: { visibility: 'none', 'line-cap': dash ? 'butt' : 'round', 'line-join': 'round' },
      paint: { 'line-color': colors[c], 'line-width': byZoom(SURFACE_WIDTH[c]), ...(dash ? { 'line-dasharray': dash } : {}) },
    };
    map.addLayer(layer, underAll);
  }

  for (const l of TRAIL_LEVELS) {
    const dash = TRAIL_DASH[l];
    map.addLayer(
      {
        id: trailLayerId(l),
        type: 'line',
        source: CYCLE_SOURCE,
        'source-layer': 'cycle_trails',
        minzoom: TRAIL_MIN_ZOOM,
        filter: ['==', ['get', 'level'], l],
        layout: { visibility: 'none', 'line-cap': dash ? 'butt' : 'round', 'line-join': 'round' },
        paint: { 'line-color': TRAIL_COLORS[dark ? 'dark' : 'light'][l], 'line-width': byZoom(TRAIL_WIDTH), ...(dash ? { 'line-dasharray': dash } : {}) },
      },
      underAll,
    );
  }

  const fonts = labelFonts(map);
  if (fonts) {
    const font = fonts.text;
    const k = fonts.own ? FONT_SCALE : 1;
    if (!map.hasImage(PLATE_IMAGE)) map.addImage(PLATE_IMAGE, plateImage(), { pixelRatio: 2, stretchX: [[10, 30]], stretchY: [[10, 22]], content: [8, 4, 32, 28] });
    map.addLayer(
      {
        id: CYCLE_REFS_LAYER,
        type: 'symbol',
        source: CYCLE_SOURCE,
        'source-layer': 'cycle_routes',
        minzoom: 10,
        filter: ['has', 'ref'],
        layout: {
          visibility: 'none',
          'symbol-placement': 'line',
          'symbol-spacing': 200,
          'symbol-sort-key': wideNarrow(0, 1),
          'icon-image': PLATE_IMAGE,
          'icon-text-fit': 'both',
          'icon-rotation-alignment': 'viewport',
          'text-field': ['join', ['split', ['get', 'ref'], ';'], ' · '] as unknown as ExpressionSpecification,
          'text-font': fonts.plate,
          'text-size': ['interpolate', ['linear'], ['zoom'], 10, fonts.own ? 14 : 11, 16, fonts.own ? 17 : 13],
          'text-rotation-alignment': 'viewport',
        },
        paint: { 'text-color': '#14140f' },
      },
      underRoute,
    );
    map.addLayer(
      {
        id: CYCLE_MTB_NAMES_LAYER,
        type: 'symbol',
        source: CYCLE_SOURCE,
        'source-layer': 'cycle_routes',
        minzoom: 12.5,
        filter: ['all', ['!', SIGNED], ['has', 'name']],
        // upright, whatever the bends: the circuits wind too much for a name along the line
        layout: { visibility: 'none', 'symbol-placement': 'line', 'symbol-spacing': 300, 'text-rotation-alignment': 'viewport', 'text-max-angle': 3600, 'text-padding': 30, 'text-field': ['concat', 'MTB ', ['get', 'name']], 'text-font': font, 'text-size': 12 * k, 'text-max-width': 9 },
        paint: { 'text-color': dark ? '#eef1ea' : '#1b2420', 'text-halo-color': dark ? '#14171a' : '#fbfbf8', 'text-halo-width': 1.6 },
      },
      underRoute,
    );
    map.addLayer(
      {
        id: CYCLE_TRAIL_NAMES_LAYER,
        type: 'symbol',
        source: CYCLE_SOURCE,
        'source-layer': 'cycle_trails',
        minzoom: 13,
        filter: ['has', 'name'],
        layout: { visibility: 'none', 'symbol-placement': 'line', 'symbol-spacing': 260, 'text-field': ['get', 'name'], 'text-font': font, 'text-size': 13 * k, 'text-offset': [0, 0.9] },
        paint: { 'text-color': dark ? '#eef1ea' : '#1b2420', 'text-halo-color': dark ? '#14171a' : '#fbfbf8', 'text-halo-width': 1.6 },
      },
      underRoute,
    );
    // a name is worth more than a height: labels higher up get their place first
    if (map.getLayer(CONTOUR_LABEL_LAYER)) map.moveLayer(CONTOUR_LABEL_LAYER, CYCLE_REFS_LAYER);
  }

  for (const t of [...CYCLE_POI_TYPES, ...SPOT_TYPES]) {
    const id = `bce-poi-${t}`;
    if (!map.hasImage(id)) map.addImage(id, poiImage(t, dark), { pixelRatio: 2 });
  }
  map.addLayer(
    {
      id: CYCLE_POI_LAYER,
      type: 'symbol',
      source: CYCLE_SOURCE,
      'source-layer': 'cycle_poi',
      minzoom: POI_MIN_ZOOM,
      layout: {
        visibility: 'none',
        'icon-image': ['concat', 'bce-poi-', ['get', 'type']],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 13, 0.75, 16, 1],
        // crowded centres: only what fits; from street level everything
        'icon-overlap': ['step', ['zoom'], 'never', 16, 'always'] as unknown as 'never',
        'icon-padding': 1,
      },
    },
    underRoute,
  );
  // few places, worth a trip: visible from far away, above the labels and icons of the basemap
  map.addLayer({
    id: CYCLE_SPOTS_LAYER,
    type: 'symbol',
    source: CYCLE_SOURCE,
    'source-layer': 'cycle_spots',
    minzoom: SPOT_MIN_ZOOM,
    layout: {
      visibility: 'none',
      'icon-image': ['concat', 'bce-poi-', ['get', 'type']],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 12, 0.8, 15, 1.1],
      'icon-overlap': 'always',
    },
  });
}

/** Brings the map in line with the settings; called after every style load and every change. */
export function applyCycleLayers(map: MlMap, cfg: AppConfig['cycle'] | null | undefined, dark: boolean, v: CycleVisibility, opacity: number, labels = 1) {
  if (!map.getSource(CYCLE_SOURCE)) {
    if (!cfg?.available || !cfg.ready || !(v.routes || v.surface || v.poi || v.spots || v.trails)) return;
    addCycleLayers(map, cfg, dark);
  }
  const show = (id: string, on: boolean) => {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  };
  for (const id of [CYCLE_MTB_LAYER, CYCLE_ROUTES_CASING, CYCLE_ROUTES_LAYER]) {
    show(id, v.routes);
    map.setPaintProperty(id, 'line-opacity', opacity);
  }
  for (const id of Object.values(FAR_WAY_LAYERS)) {
    show(id, !v.surface && (v.routes || v.poi || v.spots || v.trails)); // the surface layer draws the same ways
    map.setPaintProperty(id, 'line-opacity', ['interpolate', ['linear'], ['zoom'], 12.3, 0.15 * opacity, 13.2, 0.85 * opacity]);
  }
  show(CYCLE_REFS_LAYER, v.routes);
  show(CYCLE_MTB_NAMES_LAYER, v.routes);
  for (const id of SURFACE_LAYER_IDS) {
    show(id, v.surface);
    map.setPaintProperty(id, 'line-opacity', 0.9 * opacity);
  }
  show(CYCLE_POI_LAYER, v.poi);
  show(CYCLE_SPOTS_LAYER, v.spots);
  show(CYCLE_TRAIL_NAMES_LAYER, v.trails);
  for (const id of TRAIL_LAYER_IDS) {
    show(id, v.trails);
    map.setPaintProperty(id, 'line-opacity', 0.95 * opacity);
  }
  // numbers, names and stops lie above the route's veil: they step back on their own
  for (const id of [CYCLE_REFS_LAYER, CYCLE_MTB_NAMES_LAYER, CYCLE_TRAIL_NAMES_LAYER, CYCLE_POI_LAYER])
    if (map.getLayer(id)) for (const p of ['icon-opacity', 'text-opacity'] as const) map.setPaintProperty(id, p, labels);
  map.setFilter(CYCLE_POI_LAYER, poiFilter(v.poiTypes));
}

// ---------- detail of a clicked place ----------

export interface CycleRouteInfo {
  ref?: string;
  name?: string;
  network?: string;
  route?: string;
}
export interface CycleWayInfo {
  highway?: string;
  surface?: string;
  smoothness?: string;
  tracktype?: string;
  bicycle?: string;
  class: SurfaceClass;
}
export interface CycleTrailInfo {
  level: TrailLevel;
  scale?: string;
  name?: string;
  surface?: string;
  oneway?: string;
}
export interface CyclePoiInfo {
  type: CyclePoiType | SpotType;
  name?: string;
  surface?: string;
  opening_hours?: string;
  repair?: string;
  osm?: string;
  position: [number, number];
}
export interface CycleDetail {
  routes: CycleRouteInfo[];
  way: CycleWayInfo | null;
  trail: CycleTrailInfo | null;
  poi: CyclePoiInfo | null;
}

/** Routes of a way from its tile attribute "routes" (JSON); malformed data gives an empty list. */
export function parseRoutes(json: unknown): CycleRouteInfo[] {
  try {
    const v = JSON.parse(String(json)) as unknown;
    return Array.isArray(v) ? v.filter((r): r is CycleRouteInfo => !!r && typeof r === 'object') : [];
  } catch {
    return [];
  }
}

const hits = (map: MlMap, p: { x: number; y: number }, r: number, layers: string[]) => {
  const ids = layers.filter((l) => map.getLayer(l));
  return ids.length ? map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: ids }) : [];
};

/** Many places are named just "Pumptrack" in OSM: that is their type, not a name. */
export const spotName = (name: string | undefined) => (name && !/^(pump.?tra[ck]k?|skate ?park)$/i.test(name.trim()) ? name : undefined);

/** A bike spot or a stop under the pointer. */
export function cyclePoiAt(map: MlMap, p: { x: number; y: number }): CyclePoiInfo | null {
  const f = hits(map, p, 4, [CYCLE_SPOTS_LAYER])[0] ?? hits(map, p, 4, [CYCLE_POI_LAYER])[0];
  if (!f || f.geometry.type !== 'Point') return null;
  const info = f.properties as Omit<CyclePoiInfo, 'position'>;
  return { ...info, name: isSpot(info.type) ? spotName(info.name) : info.name, position: f.geometry.coordinates as [number, number] };
}

/** Route, surface and trail under the pointer; the way right under it wins over ways nearby. */
export function cycleLinesAt(map: MlMap, p: { x: number; y: number }): Omit<CycleDetail, 'poi'> | null {
  const nearest = (layers: string[]) => hits(map, p, 1, layers)[0] ?? hits(map, p, 6, layers)[0];
  const route = nearest([CYCLE_ROUTES_LAYER, CYCLE_MTB_LAYER]);
  const way = nearest(SURFACE_LAYER_IDS);
  const trail = nearest(TRAIL_LAYER_IDS);
  if (!route && !way && !trail) return null;
  return { routes: route ? parseRoutes(route.properties.routes) : [], way: way ? (way.properties as CycleWayInfo) : null, trail: trail ? (trail.properties as CycleTrailInfo) : null };
}

/** Plain link to a Google Maps search for the business around its position (no API, no key). */
export function googleMapsUrl(name: string, [lng, lat]: [number, number]): string {
  return `https://www.google.com/maps/search/${encodeURIComponent(name)}/@${lat.toFixed(6)},${lng.toFixed(6)},17z`;
}

export const osmUrl = (id: string | undefined) => (id && /^(node|way|relation)\/\d+$/.test(id) ? `https://www.openstreetmap.org/${id}` : null);

