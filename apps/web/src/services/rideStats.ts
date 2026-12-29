import type { RideLog } from './rideDb';

type Ride = Pick<RideLog, 'startedAt' | 'distance'>;
export interface Total {
  distance: number;
  count: number;
}

/** Totals of this week (from Monday), month and year by the calendar of the phone, and the longest ride of all. */
export function rideStats<T extends Ride>(rides: T[], now = new Date()): { week: Total; month: Total; year: Total; longest: T | null } {
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  const since = (from: Date): Total => {
    const those = rides.filter((r) => Date.parse(r.startedAt) >= from.getTime());
    return { distance: those.reduce((a, r) => a + r.distance, 0), count: those.length };
  };
  return {
    week: since(new Date(y, m, d - ((now.getDay() + 6) % 7))),
    month: since(new Date(y, m, 1)),
    year: since(new Date(y, 0, 1)),
    longest: rides.reduce<T | null>((a, r) => (a && a.distance >= r.distance ? a : r), null),
  };
}
