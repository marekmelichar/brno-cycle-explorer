import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';

/**
 * "Topo" restyling of an OpenMapTiles style (OpenFreeMap Liberty): a hiking-map sheet with white
 * open land, green woods and brown contours; the night sheet is the same map in slate.
 */
export interface TopoPalette {
  land: string; wood: string; grass: string; built: string; building: string;
  water: string; stream: string; contour: string; contourMajor: string;
  road: string; roadCasing: string; minor: string; minorCasing: string; path: string; rail: string;
  ink: string; soft: string; waterInk: string; halo: string;
}

export const TOPO: Record<'day' | 'night', TopoPalette> = {
  day: {
    land: '#fbfbf8', wood: '#cfe0b9', grass: '#e6eed8', built: '#ecebe6', building: '#dad7cf',
    water: '#a9d3ea', stream: '#5fa9cf', contour: '#b98d5e', contourMajor: '#a0713f',
    road: '#ffffff', roadCasing: '#a9a59b', minor: '#ffffff', minorCasing: '#c9c6bd', path: '#8d877a', rail: '#6b6963',
    ink: '#1b2420', soft: '#4d5650', waterInk: '#1f5f80', halo: '#fbfbf8',
  },
  night: {
    land: '#232726', wood: '#2a3a2f', grass: '#29312c', built: '#2d3130', building: '#363b39',
    water: '#1d4556', stream: '#3c7f9b', contour: '#7d6547', contourMajor: '#a3835a',
    road: '#59605d', roadCasing: '#171a19', minor: '#444b48', minorCasing: '#232726', path: '#737a74', rail: '#8b918d',
    ink: '#eef1ea', soft: '#b9c1ba', waterInk: '#8cc6de', halo: '#1d2120',
  },
};

/**
 * Night sheet of the "cycling" basemap: flat neutral charcoal, quieter than the topo sheet. Only the
 * cycling layers carry a strong colour; woods and water are just tinted. It draws no contours.
 */
export const CYCLING_NIGHT: TopoPalette = {
  land: '#1a1c1f', wood: '#1e2722', grass: '#1e2422', built: '#212327', building: '#2a2d31',
  water: '#1a303e', stream: '#2b5268', contour: '#1a1c1f', contourMajor: '#1a1c1f',
  road: '#4a4e54', roadCasing: '#121315', minor: '#373a3f', minorCasing: '#1f2124', path: '#5c6067', rail: '#54585e',
  ink: '#e6e8ea', soft: '#a3a8ae', waterInk: '#7fb0ca', halo: '#141517',
};

type Props = Record<string, unknown>;

function restyle(layer: LayerSpecification, c: TopoPalette, night: boolean): LayerSpecification {
  const id = layer.id;
  const sl = 'source-layer' in layer ? layer['source-layer'] : undefined;
  const paint = (p: Props) => ({ ...layer, paint: { ...(layer.paint as Props), ...p } }) as LayerSpecification;
  const hide = () => ({ ...layer, layout: { ...(layer.layout as Props), visibility: 'none' } }) as LayerSpecification;

  switch (layer.type) {
    case 'background':
      return paint({ 'background-color': c.land });
    case 'raster':
    case 'fill-extrusion':
      return hide();
    case 'fill':
      // parks and protected areas would tint whole valleys; woods and grass carry the green
      if (sl === 'park') return hide();
      if (sl === 'landcover') {
        if (/wood|forest/.test(id)) return paint({ 'fill-color': c.wood, 'fill-opacity': 1 });
        if (/grass/.test(id)) return paint({ 'fill-color': c.grass, 'fill-opacity': 1 });
        return night ? hide() : layer;
      }
      if (sl === 'landuse') return paint({ 'fill-color': /pitch|track|cemetery/.test(id) ? c.grass : c.built });
      if (sl === 'water') return paint({ 'fill-color': c.water });
      if (sl === 'building') return paint({ 'fill-color': c.building, 'fill-outline-color': c.building });
      if (sl === 'aeroway') return paint({ 'fill-color': c.built });
      if (sl === 'transportation') return hide(); // pattern of pedestrian areas
      return layer;
    case 'line':
      if (sl === 'park') return hide();
      if (sl === 'waterway') return paint({ 'line-color': c.stream });
      if (sl === 'aeroway') return paint({ 'line-color': c.minorCasing });
      if (sl === 'boundary') return paint({ 'line-color': c.soft });
      if (sl === 'transportation') {
        if (/rail/.test(id)) return paint({ 'line-color': c.rail });
        const minor = /minor|service_track|street|link/.test(id);
        if (/casing/.test(id)) return paint({ 'line-color': minor || /path/.test(id) ? c.minorCasing : c.roadCasing });
        if (/path_pedestrian/.test(id)) return paint({ 'line-color': c.path });
        return paint({ 'line-color': minor ? c.minor : c.road });
      }
      return layer;
    case 'symbol': {
      if (sl === 'poi' && !/transit|r1$/.test(id)) return hide();
      if (/shield/.test(id)) return layer; // text belongs to its sign
      const water = sl === 'waterway' || sl === 'water_name';
      const quiet = sl === 'poi' || sl === 'transportation_name';
      return paint({
        'text-color': water ? c.waterInk : quiet ? c.soft : c.ink,
        'text-halo-color': c.halo,
        'text-halo-width': 1.6,
        'text-halo-blur': 0,
        ...(sl === 'poi' ? { 'icon-opacity': 0.75 } : {}),
      });
    }
    default:
      return layer;
  }
}

const sourceLayer = (l: LayerSpecification) => ('source-layer' in l ? l['source-layer'] : undefined);

/**
 * Restyles and reorders the layers. Liberty draws one-way arrows (its first symbol layer, where our
 * overlays go), then bridges and buildings, which would cut into routes, plates and stop icons. The
 * sheet has no arrows and draws buildings under the roads, so only labels stay above the overlays.
 */
export function applyTopoVariant(style: StyleSpecification, night: boolean, palette = TOPO[night ? 'night' : 'day']): StyleSpecification {
  const all = style.layers
    .filter((l) => !(l.type === 'symbol' && sourceLayer(l) === 'transportation'))
    .map((l) => restyle(l, palette, night));
  const buildings = all.filter((l) => sourceLayer(l) === 'building');
  const rest = all.filter((l) => sourceLayer(l) !== 'building');
  const road = rest.findIndex((l) => sourceLayer(l) === 'transportation');
  const at = road < 0 ? rest.length : road;
  return { ...style, layers: [...rest.slice(0, at), ...buildings, ...rest.slice(at)] };
}
