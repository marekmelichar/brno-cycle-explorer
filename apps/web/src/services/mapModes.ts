import { CATEGORY_ORDER, type InfraCategory } from '@bce/shared';

/** What the map is for right now: three presets over the layer switches. */
export const MAP_MODES = {
  commute: { showInfra: true, showCycleRoutes: false, showCyclePoi: false, showCycleSurface: false },
  trip: { showInfra: false, showCycleRoutes: true, showCyclePoi: true, showCycleSurface: false },
  gravel: { showInfra: false, showCycleRoutes: false, showCyclePoi: false, showCycleSurface: true },
} as const;
export type MapMode = keyof typeof MAP_MODES;
export type ModeFlags = Record<keyof (typeof MAP_MODES)['commute'], boolean>;

/** The mode the switches correspond to; null when the user combined layers by hand. */
export function currentMode(s: ModeFlags): MapMode | null {
  const keys = Object.keys(MAP_MODES.commute) as Array<keyof ModeFlags>;
  return (Object.keys(MAP_MODES) as MapMode[]).find((m) => keys.every((k) => MAP_MODES[m][k] === s[k])) ?? null;
}

/** City line types listed in the legend at once; the rest is with the switches of single layers. */
export const LEGEND_CITY_TYPES = 5;

/** What the legend has to explain: only what is switched on, whatever the mode. */
export function legendParts(s: ModeFlags & { showCycleSpots?: boolean; showCycleTrails?: boolean; visibleCategories: Record<InfraCategory, boolean> }, cycleReady: boolean) {
  return {
    city: s.showInfra ? CATEGORY_ORDER.filter((c) => s.visibleCategories[c]).slice(0, LEGEND_CITY_TYPES) : [],
    routes: cycleReady && s.showCycleRoutes,
    surface: cycleReady && s.showCycleSurface,
    stops: cycleReady && s.showCyclePoi,
    spots: cycleReady && !!s.showCycleSpots,
    trails: cycleReady && !!s.showCycleTrails,
  };
}
