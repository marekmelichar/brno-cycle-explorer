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
