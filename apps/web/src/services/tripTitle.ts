import type { TFunction } from 'i18next';
import type { ActiveRoute, Waypoint } from '../store/useAppStore';
import { shortName } from './places';

/** A name of the route from its points, unless it has one of its own. */
export function tripTitle(route: ActiveRoute, waypoints: Waypoint[], t: TFunction): string {
  if (route.kind !== 'calculated' || route.name !== t('planner.plannedName') || !waypoints.length) return route.name;
  const [a, b] = [shortName(waypoints[0].name), shortName(waypoints[waypoints.length - 1].name)];
  return waypoints.length === 1 || a === b ? t('trip.loop', { name: a }) : `${a} – ${b}`;
}
