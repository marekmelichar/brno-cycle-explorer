import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { BasemapStyle } from '@bce/shared';
import { TOPO, applyTopoVariant } from './topoStyle';

export const AERIAL_SOURCE = 'bce-aerial';
export const AERIAL_LAYER = 'aerial';
/** White names with a dark edge: readable on forests as well as on roofs. */
const LABELS = { ...TOPO.night, ink: '#ffffff', soft: '#f0f2ee', waterInk: '#d3e8ec', halo: '#101312' };

export const RASTER_SOURCE = 'bce-raster';
export const RASTER_LAYER = 'raster-map';

const imageTiles = (i: NonNullable<BasemapStyle['imagery']>) => ({ type: 'raster' as const, tiles: [i.url], tileSize: 256, minzoom: i.minzoom, maxzoom: i.maxzoom, attribution: i.attribution });

/** A finished map made of images. The rest of the style only provides letters for our own layers. */
export function applyRasterVariant(style: StyleSpecification, imagery: NonNullable<BasemapStyle['imagery']>): StyleSpecification {
  return {
    ...style,
    sources: { ...style.sources, [RASTER_SOURCE]: imageTiles(imagery) },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#f8f7f3' } },
      { id: RASTER_LAYER, type: 'raster', source: RASTER_SOURCE },
      // invisible: keeps the vector tiles loaded for the stairs panel, which reads steps from them when Overpass is down
      ...(style.sources.openmaptiles
        ? [{ id: 'steps-data', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 13, filter: ['==', ['get', 'subclass'], 'steps'], paint: { 'line-opacity': 0 } } as LayerSpecification]
        : []),
    ],
  };
}

/** Aerial photos under the names of a style; its roads and areas would only cover them. */
export function applyAerialVariant(style: StyleSpecification, imagery: NonNullable<BasemapStyle['imagery']>): StyleSpecification {
  const labels = applyTopoVariant(style, true, LABELS).layers.filter((l) => l.type === 'symbol');
  const ground: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': '#1b201d' } },
    { id: AERIAL_LAYER, type: 'raster', source: AERIAL_SOURCE },
  ];
  return {
    ...style,
    sources: { ...style.sources, [AERIAL_SOURCE]: imageTiles(imagery) },
    layers: [...ground, ...labels],
  };
}
