import { haversine } from '@bce/geo';
import type { LngLat, WeatherStep } from '@bce/shared';
import { rideTime } from '../../services/places';
import { troubleOf } from '../../services/rideDay';
import type { UrbanSpot } from './urbanSpots';

export const budgets = [30, 60, 90, 120];
export type Conditions = 'unknown' | 'dry' | 'wet' | 'unsafe';
export function conditions(hours: WeatherStep[], now: number, minutes: number): Conditions {
  const relevant = hours.filter(h => Date.parse(h.time) < now + minutes * 60000 && Date.parse(h.time) + 3600000 > now);
  if (relevant.some(h => (h.temperature !== null && h.temperature <= 0) ||
    ['storm', 'snow', 'wind'].includes(troubleOf(h) ?? ''))) return 'unsafe';
  if (relevant.some(h => (h.precipitation ?? 0) > 0 || /rain|shower/.test(h.symbol ?? ''))) return 'wet';
  if (!relevant.length || relevant.some(h => h.temperature == null || h.precipitation == null)) return 'unknown';
  let end = now;
  for (const h of relevant) {
    if (Date.parse(h.time) > end) return 'unknown';
    end = Date.parse(h.time) + 3600000;
  }
  return end < now + minutes * 60000 ? 'unknown' : 'dry';
}

export function meetsLimit(s: UrbanSpot, limit: number) {
  return limit === 0 || (!!s.difficulty && Number(s.difficulty.slice(-1)) <= limit);
}

export interface PersonalSpots {
  custom: UrbanSpot[];
  favourites: string[];
  visited: string[];
  recent: string[];
}

export function surprise(pool: UrbanSpot[], home: LngLat, minutes: number, weather: Conditions,
  personal: PersonalSpots, previous: string[], random = Math.random) {
  if (weather === 'unsafe') return [];
  const ranked = pool.filter(s => !s.approximate && (weather !== 'wet' || ['concrete', 'asphalt'].includes(s.surface)))
    .map(spot => {
      const km = haversine(home, spot.position) / 1000;
      const weight = (personal.favourites.includes(spot.name) ? 2 : 1) *
        (personal.visited.includes(spot.name) ? 0.6 : 1) *
        (personal.recent.includes(spot.name) ? 0.35 : 1) / (1 + km);
      return { spot, km, rank: -Math.log(Math.max(random(), 1e-10)) / weight };
    })
    .filter(x => rideTime(Math.max(0, x.km * 1000 - 60) * 2) <= (minutes - 10) * 60)
    .sort((a, b) => Number(previous.includes(a.spot.name)) - Number(previous.includes(b.spot.name)) || a.rank - b.rank);
  const count = minutes / 30;
  return ranked.slice(0, Math.min(4, count)).map(x => x.spot);
}
