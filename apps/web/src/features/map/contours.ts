import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import mlcontour from 'maplibre-contour';
import type { TerrainConfig } from '@bce/shared';
import { labelFonts } from './mapFont';
import type { TopoPalette } from './topoStyle';

/** Contour lines computed in the browser (in a worker) from the same elevation tiles as the relief shading. */
export const CONTOUR_SOURCE = 'bce-contours';
export const CONTOUR_LAYER = 'bce-contour-lines';
export const CONTOUR_LABEL_LAYER = 'bce-contour-labels';
export const CONTOUR_MIN_ZOOM = 11;
/** Zoom → [every line, thick labelled line] in metres. */
export const CONTOUR_STEPS: Record<number, [number, number]> = { 11: [50, 100], 12: [20, 100], 13: [10, 50] };

let dem: { url: string; source: InstanceType<typeof mlcontour.DemSource> } | null = null;

/** One DEM source (worker + tile cache) per elevation URL, shared by all style loads. */
function demFor(t: TerrainConfig) {
  if (dem?.url !== t.url) {
    // elevation data gets noisy past z13 and the lines would shake
    const source = new mlcontour.DemSource({ id: 'bce-dem', url: t.url, encoding: t.encoding, maxzoom: Math.min(t.maxzoom, 13), worker: true, cacheSize: 80 });
    source.setupMaplibre(maplibregl);
    dem = { url: t.url, source };
  }
  return dem.source;
}

/** `strength` 1 = the lines of a hiking map; less for a map where they are only a hint. */
export function addContourLayers(map: MlMap, t: TerrainConfig, c: TopoPalette, strength: number, before: string | undefined, labelBefore: string | undefined) {
  if (map.getSource(CONTOUR_SOURCE)) return;
  map.addSource(CONTOUR_SOURCE, {
    type: 'vector',
    tiles: [demFor(t).contourProtocolUrl({ thresholds: CONTOUR_STEPS, elevationKey: 'ele', levelKey: 'level', contourLayer: 'contours', overzoom: 1 })],
    minzoom: CONTOUR_MIN_ZOOM,
    maxzoom: 14,
  });
  map.addLayer(
    {
      id: CONTOUR_LAYER,
      type: 'line',
      source: CONTOUR_SOURCE,
      'source-layer': 'contours',
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': ['match', ['get', 'level'], 1, c.contourMajor, c.contour],
        'line-width': ['match', ['get', 'level'], 1, strength < 1 ? 1 : 1.3, 0.7],
        'line-opacity': ['match', ['get', 'level'], 1, 0.85 * strength, 0.6 * strength],
      },
    },
    before,
  );
  const fonts = labelFonts(map);
  if (!fonts) return;
  map.addLayer(
    {
      id: CONTOUR_LABEL_LAYER,
      type: 'symbol',
      source: CONTOUR_SOURCE,
      'source-layer': 'contours',
      minzoom: 12.5,
      filter: ['==', ['get', 'level'], 1],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 420,
        'text-field': ['to-string', ['get', 'ele']],
        'text-font': fonts.text,
        'text-size': 11.5,
      },
      paint: { 'text-color': c.contourMajor, 'text-halo-color': c.halo, 'text-halo-width': 1.5 },
    },
    labelBefore,
  );
}
