import { useAppStore, type SavedRoute } from '../store/useAppStore';
import { linesBounds } from './geometry';

/** Shows a saved route on the map, with its points in the planner. */
export function openSavedRoute(r: SavedRoute) {
  const s = useAppStore.getState();
  s.set({
    activeRoute: { kind: r.kind, name: r.name, lines: r.lines, elevations: r.elevations ?? null, osm: r.osm ?? null, engineDistance: r.distance, turns: r.turns ?? null },
    waypoints: r.waypoints,
    candidates: [],
    selectedCandidateId: null,
    selectedSectionId: null,
    routeDirty: false,
    planEdit: false,
  });
  const b = linesBounds(r.lines);
  if (b) s.fitTo(b);
}
