import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { BasemapStyle } from '@bce/shared';
import { TOPO, applyTopoVariant } from './topoStyle';

export const AERIAL_SOURCE = 'bce-aerial';
export const AERIAL_LAYER = 'aerial';
/** White names with a dark edge: readable on forests as well as on roofs. */
const LABELS = { ...TOPO.night, ink: '#ffffff', soft: '#f0f2ee', waterInk: '#d3e8ec', halo: '#101312' };

/** Aerial photos under the names of a style; its roads and areas would only cover them. */
export function applyAerialVariant(style: StyleSpecification, imagery: NonNullable<BasemapStyle['imagery']>): StyleSpecification {
  const labels = applyTopoVariant(style, true, LABELS).layers.filter((l) => l.type === 'symbol');
  const ground: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': '#1b201d' } },
    { id: AERIAL_LAYER, type: 'raster', source: AERIAL_SOURCE },
  ];
  return {
    ...style,
    sources: { ...style.sources, [AERIAL_SOURCE]: { type: 'raster', tiles: [imagery.url], tileSize: 256, minzoom: imagery.minzoom, maxzoom: imagery.maxzoom, attribution: imagery.attribution } },
    layers: [...ground, ...labels],
  };
}
