import type { LngLat } from '@bce/shared';

/** Time of sunset (ms) on the day of `at`, to a few minutes; null where the sun does not set. */
export function sunset(at: Date, [lon, lat]: LngLat): number | null {
  const start = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate());
  const day = Math.round((start - Date.UTC(at.getUTCFullYear(), 0, 0)) / 86_400_000);
  const rad = Math.PI / 180;
  const declination = -23.44 * rad * Math.cos((2 * Math.PI * (day + 10)) / 365);
  const cosH = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(declination)) / (Math.cos(lat * rad) * Math.cos(declination));
  if (Math.abs(cosH) > 1) return null;
  const b = (2 * Math.PI * (day - 81)) / 364;
  const equation = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b); // minutes the sun runs ahead of the clock
  return start + (720 - 4 * lon - equation + (4 * Math.acos(cosH)) / rad) * 60_000;
}
