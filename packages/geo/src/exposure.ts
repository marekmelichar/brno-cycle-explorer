import type { InfraCategory, LngLat, OsmInterval } from '@bce/shared';
import { haversine, interpolate } from './distance';
import type { RouteSection } from './matching';
import { osmClass } from './osm';

/**
 * How much a stretch of a route has to do with cars. City records decide first; stretches without
 * a record are judged by their OSM tags. Without either the answer is "unknown", never a guess.
 */
export type ExposureClass = 'car_free' | 'lane' | 'calm' | 'road' | 'unknown';

export const EXPOSURE_CLASSES: Array<{ id: ExposureClass; color: string }> = [
  { id: 'car_free', color: '#1baf7a' },
  { id: 'lane', color: '#9085e9' },
  { id: 'calm', color: '#eda100' },
  { id: 'road', color: '#e34948' },
  { id: 'unknown', color: '#8a939c' },
];

/** A cycle lane in the direction of travel (BRouter marks ways ridden against their OSM direction). */
const isLane = (tags: Record<string, string>) =>
  tags.cycleway === 'lane' || tags['cycleway:both'] === 'lane' || tags[tags.reversedirection === 'yes' ? 'cycleway:left' : 'cycleway:right'] === 'lane';

function osmExposure(tags: Record<string, string> | null): ExposureClass {
  if (!tags) return 'unknown';
  switch (osmClass(tags)) {
    case 'cycleway':
    case 'path':
    case 'pedestrian':
    case 'steps':
      return 'car_free';
    case 'track':
    case 'quiet_street':
    case 'service':
      return isLane(tags) ? 'lane' : 'calm';
    case 'minor_road':
    case 'main_road':
      return isLane(tags) ? 'lane' : 'road';
    default:
      return 'unknown';
  }
}

export function exposureClass(category: InfraCategory | null, tags: Record<string, string> | null): ExposureClass {
  switch (category) {
    case 'separated_path':
    case 'shared_path':
    case 'no_motor_traffic':
      return 'car_free';
    case 'reserved_lane':
    case 'protective_lane':
      return 'lane';
    // both run in mixed traffic; how busy the street is only OSM can tell
    case 'contraflow':
    case 'pictogram': {
      const o = osmExposure(tags);
      return o === 'calm' || o === 'road' ? o : category === 'pictogram' ? 'road' : 'calm';
    }
    default:
      return osmExposure(tags);
  }
}

export interface ExposureRun {
  cls: ExposureClass;
  sectionId: number;
  length: number;
  coordinates: LngLat[];
}

/** Part of a line between two distances from its start. */
function sliceLine(line: LngLat[], from: number, to: number): LngLat[] {
  const out: LngLat[] = [];
  let d = 0;
  for (let i = 1; i < line.length; i++) {
    const len = haversine(line[i - 1], line[i]);
    const end = d + len;
    if (len > 0 && end > from && d < to) {
      if (!out.length) out.push(from > d ? interpolate(line[i - 1], line[i], (from - d) / len) : line[i - 1]);
      out.push(to < end ? interpolate(line[i - 1], line[i], (to - d) / len) : line[i]);
    }
    d = end;
  }
  return out;
}

/** Splits analysed sections by exposure. `scale` = engine metres per analysed metre (see osmForRange). */
export function exposureRuns(sections: RouteSection[], osm: OsmInterval[] | null | undefined, scale = 1): ExposureRun[] {
  const out: ExposureRun[] = [];
  for (const s of sections) {
    const end = s.startDistance + s.length;
    const parts: Array<{ to: number; cls: ExposureClass }> = [];
    let at = s.startDistance;
    const add = (to: number, tags: Record<string, string> | null) => {
      if (to <= at) return;
      const cls = exposureClass(s.category, tags);
      const last = parts[parts.length - 1];
      if (last?.cls === cls) last.to = to;
      else parts.push({ to, cls });
      at = to;
    };
    for (const iv of osm ?? []) {
      if (iv.to / scale <= at) continue;
      if (iv.from / scale >= end) break;
      add(Math.min(iv.from / scale, end), null); // a gap in the tags
      add(Math.min(iv.to / scale, end), iv.tags);
    }
    add(end, null);
    let from = s.startDistance;
    for (const p of parts) {
      const coordinates = parts.length === 1 ? s.coordinates : sliceLine(s.coordinates, from - s.startDistance, p.to - s.startDistance);
      out.push({ cls: p.cls, sectionId: s.id, length: p.to - from, coordinates });
      from = p.to;
    }
  }
  return out;
}

export function exposureLengths(runs: ExposureRun[]): Record<ExposureClass, number> {
  const out: Record<ExposureClass, number> = { car_free: 0, lane: 0, calm: 0, road: 0, unknown: 0 };
  for (const r of runs) out[r.cls] += r.length;
  return out;
}
