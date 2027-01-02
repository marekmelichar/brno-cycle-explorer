import type { LngLat, OsmInterval, RouteTurn } from '@bce/shared';

/** The route currently analysed and shown on the map. `kind` tells its provenance. */
export interface ActiveRoute {
  kind: 'gpx' | 'calculated' | 'manual';
  name: string;
  lines: LngLat[][];
  /** Elevation per vertex for GPX, or engine samples for calculated routes */
  elevations: Array<number | null> | null;
  meta?: Record<string, string | number>;
  /** OSM way tags along a calculated route (BRouter), as engine-distance intervals. */
  osm?: OsmInterval[] | null;
  /** Route length as measured by the engine, to align OSM intervals with the analysis. */
  engineDistance?: number;
  turns?: RouteTurn[] | null;
  /** Language-neutral id of the variant, to calculate the same kind of route again. */
  variantCode?: string;
  strictPaved?: boolean;
  urbanHour?: { budget: number; riding: number; stops: string[] };
}
