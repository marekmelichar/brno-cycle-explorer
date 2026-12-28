import { CATEGORY_ORDER, type InfraCategory } from '@bce/shared';

/** Switches of the main layers. */
export type MainLayerFlags = Record<'showInfra' | 'showCycleRoutes' | 'showCycleSurface' | 'showCyclePoi', boolean>;

/** City line types listed in the legend at once; the rest is with the switches of single layers. */
export const LEGEND_CITY_TYPES = 5;

/** What the legend has to explain: only what is switched on. */
export function legendParts(s: MainLayerFlags & { showCycleSpots?: boolean; showCycleTrails?: boolean; visibleCategories: Record<InfraCategory, boolean> }, cycleReady: boolean) {
  return {
    city: s.showInfra ? CATEGORY_ORDER.filter((c) => s.visibleCategories[c]).slice(0, LEGEND_CITY_TYPES) : [],
    routes: cycleReady && s.showCycleRoutes,
    surface: cycleReady && s.showCycleSurface,
    stops: cycleReady && s.showCyclePoi,
    spots: cycleReady && !!s.showCycleSpots,
    trails: cycleReady && !!s.showCycleTrails,
  };
}
