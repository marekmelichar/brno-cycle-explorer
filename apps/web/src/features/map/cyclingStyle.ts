import type { ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { applyTopoVariant, sourceLayer, type TopoPalette } from './topoStyle';

/**
 * "Cycling" sheet of an OpenMapTiles style (OpenFreeMap Liberty): a map for bikes, not for cars.
 * What one rides on is drawn (field and forest ways, solid when paved), busy roads are told apart
 * from quiet streets, green areas get quiet contours, and everything else steps back so that only
 * the cycling layers carry a strong colour. Water is grey-green on purpose: blue means a cycle path.
 */
export interface CyclingPalette extends TopoPalette {
  /** Motorways to primary roads. */
  busy: string;
  footway: string;
  border: string;
  stop: string;
}

export const CYCLING: Record<'day' | 'night', CyclingPalette> = {
  day: {
    land: '#f6f5f0', wood: '#cfdfbf', grass: '#e2ebd4', built: '#efece5', building: '#dfdad0',
    water: '#bfd3d2', stream: '#a2bcbc', contour: '#b59f7c', contourMajor: '#a88f68',
    road: '#ddd5c7', roadCasing: '#a99f8e', minor: '#ffffff', minorCasing: '#d5cec1', path: '#8b7a5c', rail: '#bdb8ae',
    ink: '#1b2420', soft: '#5b625d', waterInk: '#4f6e72', halo: '#f8f7f3',
    busy: '#c9bfae', footway: '#d0c8ba', border: '#d3cfc6', stop: '#7a807c',
  },
  night: {
    land: '#1b1d1f', wood: '#1d2f25', grass: '#1f2923', built: '#212326', building: '#2c2f34',
    water: '#26393d', stream: '#3a5559', contour: '#6b6250', contourMajor: '#7d725c',
    road: '#5f636a', roadCasing: '#141517', minor: '#3a3d43', minorCasing: '#1f2124', path: '#a59c86', rail: '#4d5056',
    ink: '#eceeea', soft: '#a7aca8', waterInk: '#8ba6a9', halo: '#17191a',
    busy: '#7b7f86', footway: '#4a4d52', border: '#3a3f3d', stop: '#8d928f',
  },
};

/** Fill of the built-up area; the contours go right under it, so they stay out of the streets. */
export const BUILT_UP_LAYER = 'bce-built-up';
/** Around the houses where OpenStreetMap has no land use (the old town): covers the contours there too. */
export const HOUSES_LAYER = 'bce-built-up-houses';
/** Solid only where the surface is known to be paved. */
export const WAY_DASH: [number, number] = [3, 1.6];
export const WAY_LAYERS = { unknown: 'bce-way-unknown', unpaved: 'bce-way-unpaved', paved: 'bce-way-paved' } as const;
/** A symbol of the basemap among its labels, not one of our overlays: no "bce-". */
const STOP_LAYER = 'poi_transit_dot';

/** Ways worth riding outside the streets: tracks, and paths that are not pavements or stairs. */
const WAY: ExpressionSpecification = ['any', ['==', ['get', 'class'], 'track'], ['all', ['==', ['get', 'class'], 'path'], ['in', ['get', 'subclass'], ['literal', ['path', 'cycleway', 'bridleway']]]]];
const IN_TUNNEL: ExpressionSpecification = ['==', ['get', 'brunnel'], 'tunnel'];
const BUILT_UP = ['residential', 'commercial', 'retail', 'industrial', 'garages', 'college', 'university', 'school', 'kindergarten', 'hospital', 'railway', 'bus_station'];

const byZoom = (...stops: number[]): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], ...stops] as unknown as ExpressionSpecification;
type Props = Record<string, unknown>;

function quiet(layer: LayerSpecification, c: CyclingPalette): LayerSpecification {
  const { id } = layer;
  const sl = sourceLayer(layer);
  const change = (paint: Props, layout: Props = {}, rest: Props = {}) =>
    ({ ...layer, ...rest, paint: { ...(layer.paint as Props), ...paint }, layout: { ...(layer.layout as Props), ...layout } }) as LayerSpecification;

  if (layer.type === 'line') {
    if (sl === 'boundary') return change({ 'line-color': c.border, 'line-width': 1 });
    if (sl !== 'transportation' || /rail/.test(id)) return layer;
    if (/service_track|path_pedestrian/.test(id) && !/^tunnel/.test(id)) {
      const filter = ['all', ...(layer.filter ? [layer.filter] : []), ['!', WAY]] as unknown as FilterSpecification;
      // pavements and park walks are a web of lines that says nothing from afar
      if (/path_pedestrian/.test(id)) return change(/casing/.test(id) ? {} : { 'line-color': c.footway }, {}, { filter, minzoom: 15 });
      return change({}, {}, { filter });
    }
    if (/trunk|motorway(_casing)?$/.test(id) && !/casing/.test(id)) return change({ 'line-color': c.busy });
    return layer;
  }
  if (layer.type === 'symbol') {
    const water = sl === 'waterway' || sl === 'water_name';
    const italic = JSON.stringify(layer.layout?.['text-font'] ?? '').includes('Italic');
    const font = italic && !water ? { 'text-font': ['Noto Sans Regular'] } : {};
    if (id === 'poi_r1') return change({}, { visibility: 'none' });
    if (id === 'poi_transit') return change({}, { ...font, 'icon-image': '', 'text-offset': [0.6, 0], 'text-size': 11, 'text-padding': 14 }, { minzoom: 14 });
    if (id === 'label_other') return change({ 'text-color': c.soft }, { ...font, 'text-size': byZoom(8, 9, 12, 11, 15, 13) });
    return change({}, font);
  }
  return layer;
}

export function applyCyclingVariant(style: StyleSpecification, night: boolean): StyleSpecification {
  const c = CYCLING[night ? 'night' : 'day'];
  const layers = applyTopoVariant(style, night, c).layers.map((l) => quiet(l, c));
  const insert = (before: (l: LayerSpecification) => boolean, ...added: LayerSpecification[]) => {
    const at = layers.findIndex(before);
    if (at >= 0) layers.splice(at, 0, ...added);
  };

  const roads = style.layers.find((l) => sourceLayer(l) === 'transportation');
  if (!roads || !('source' in roads)) return { ...style, layers };
  const source = roads.source as string;

  insert((l) => ['waterway', 'water', 'building', 'transportation'].includes(sourceLayer(l) ?? ''), {
    id: BUILT_UP_LAYER,
    type: 'fill',
    source,
    'source-layer': 'landuse',
    filter: ['in', ['get', 'class'], ['literal', BUILT_UP]],
    paint: { 'fill-color': c.built },
  }, {
    id: HOUSES_LAYER,
    type: 'line',
    source,
    'source-layer': 'building',
    minzoom: 13,
    layout: { 'line-join': 'round' },
    // some 30 m to each side of the walls
    paint: { 'line-color': c.built, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 13, 10, 19, 640] },
  });
  const way = (kind: keyof typeof WAY_LAYERS, surface: ExpressionSpecification, width: number, paint: Props): LayerSpecification =>
    ({
      id: WAY_LAYERS[kind],
      type: 'line',
      source,
      'source-layer': 'transportation',
      minzoom: 12.5,
      filter: ['all', WAY, ['!', IN_TUNNEL], surface],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': c.path, 'line-width': byZoom(13, 0.8 * width, 14, 1.6 * width, 17, 3.6 * width), ...paint },
    }) as LayerSpecification;
  insert(
    (l) => sourceLayer(l) === 'transportation' && !/^tunnel/.test(l.id),
    way('unknown', ['!', ['has', 'surface']], 0.9, { 'line-opacity': 0.65, 'line-dasharray': WAY_DASH }),
    way('unpaved', ['==', ['get', 'surface'], 'unpaved'], 1, { 'line-opacity': 0.9, 'line-dasharray': WAY_DASH }),
    way('paved', ['==', ['get', 'surface'], 'paved'], 1.1, {}),
  );
  const transit = style.layers.find((l) => l.id === 'poi_transit');
  if (transit?.type === 'symbol')
    insert((l) => l.id === 'poi_transit', {
      id: STOP_LAYER,
      type: 'circle',
      source,
      'source-layer': 'poi',
      minzoom: 14,
      ...(transit.filter ? { filter: transit.filter } : {}),
      paint: { 'circle-radius': 3, 'circle-color': c.halo, 'circle-stroke-color': c.stop, 'circle-stroke-width': 1.5 },
    });
  return { ...style, layers };
}
