/** When a new version of the app may replace the running one. */

/** What a reload would do to the work in progress: nothing, only a new calculation of the plan, or its loss. */
export type Loss = 'none' | 'plan' | 'work';

export interface Work {
  activeRoute: { kind: 'gpx' | 'calculated' | 'manual'; strictPaved?: boolean } | null;
  waypoints: readonly unknown[];
  plannerMode: 'auto' | 'manual';
  manualLine: readonly unknown[];
  gpx: unknown;
  urbanSelection: readonly unknown[];
}

/** `typing`: a field has a text in it. */
export function lossOf(s: Work, typing: boolean): Loss {
  if (typing || s.gpx || s.manualLine.length || s.urbanSelection.length) return 'work';
  if (!s.waypoints.length) return s.activeRoute ? 'work' : 'none';
  // the plan survives as a shared link, which does not know the promise of a paved surface
  const kept = s.plannerMode === 'auto' && !s.activeRoute?.strictPaved && (!s.activeRoute || s.activeRoute.kind === 'calculated');
  return kept ? 'plan' : 'work';
}

export type UpdateStep = 'wait' | 'tell' | 'reload';
/**
 * Reloads on its own only for a user who has just come back, has not touched anything yet and has
 * nothing to lose; never twice in a row. During a ride nothing happens, not even a message.
 */
export function updateStep(s: { riding: boolean; loss: Loss; touched: boolean; reloadedLately: boolean }): UpdateStep {
  if (s.riding) return 'wait';
  return s.loss === 'none' && !s.touched && !s.reloadedLately ? 'reload' : 'tell';
}
