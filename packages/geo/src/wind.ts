import type { LngLat } from '@bce/shared';
import { bearing, haversine } from './distance';

export interface WindExposure {
  /** Metres ridden into the wind (within ±45° of where it comes from), with it, and across it. */
  head: number;
  tail: number;
  cross: number;
}

/** Smallest angle between two bearings, 0–180°. */
const angleDiff = (a: number, b: number) => {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
};

/**
 * How a route meets a wind blowing FROM `windFrom` (degrees, meteorological convention).
 * Direction of travel = coordinate order. Segments shorter than 1 m are ignored (GPS jitter).
 */
export function windExposure(lines: LngLat[][], windFrom: number): WindExposure {
  const out: WindExposure = { head: 0, tail: 0, cross: 0 };
  for (const line of lines)
    for (let i = 1; i < line.length; i++) {
      const len = haversine(line[i - 1], line[i]);
      if (len < 1) continue;
      const d = angleDiff(bearing(line[i - 1], line[i]), windFrom);
      if (d <= 45) out.head += len;
      else if (d >= 135) out.tail += len;
      else out.cross += len;
    }
  return out;
}
