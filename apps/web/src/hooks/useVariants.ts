import { useMemo } from 'react';
import { analyzeRoute, elevationStats, exposureLengths, exposureRuns, scoreRoute, type ExposureClass, type InfraIndex, type MatchOptions, type RouteAnalysis, type RouteScore } from '@bce/geo';
import type { RouteCandidate, RoutePreference } from '@bce/shared';
import type { TFunction } from 'i18next';
import { useI18n } from '../i18n';
import { rideTime } from '../services/places';
import { shownVariants, variantBadges, variantTitle } from '../services/variant';
import { useAppStore } from '../store/useAppStore';
import { useInfraIndex } from './data';

export interface Variant {
  c: RouteCandidate;
  title: string;
  duration: number;
  gain: number | null;
  score: RouteScore | null;
  /** Metres per exposure class; null until the city data is loaded. */
  exposure: Record<ExposureClass, number> | null;
}

function rate(candidates: RouteCandidate[], index: InfraIndex | null, options: MatchOptions, preference: RoutePreference, t: TFunction): Variant[] {
  const shortest = Math.min(...candidates.map((c) => c.distance));
  const list = candidates.map((c) => {
    const analysis: RouteAnalysis | null = index ? analyzeRoute([c.coordinates], index, options) : null;
    const gain = c.elevation ? elevationStats(c.elevation)?.gain ?? null : null;
    return {
      c,
      gain,
      duration: rideTime(c.distance),
      score: analysis && scoreRoute(analysis, preference, { elevationGain: gain, shortestDistance: shortest }),
      exposure: analysis && exposureLengths(exposureRuns(analysis.sections, c.osm, analysis.totalLength ? c.distance / analysis.totalLength : 1)),
    };
  });
  const badges = variantBadges(list.map(({ c, gain }) => ({ id: c.id, distance: c.distance, gain, noise: c.noise })));
  return list.map((x) => ({ ...x, title: variantTitle(x.c, badges.get(x.c.id) ?? [], t) })).sort((a, b) => (b.score?.score ?? 0) - (a.score?.score ?? 0));
}

// the panel and the map show the same variants: matching them to the city data once is enough
let last: { args: Parameters<typeof rate>; result: Variant[] } | null = null;
function rateOnce(...args: Parameters<typeof rate>): Variant[] {
  if (!last || last.args.some((a, i) => a !== args[i])) last = { args, result: rate(...args) };
  return last.result;
}

/** Calculated variants, the best one first. */
export function useVariants(): Variant[] {
  const candidates = useAppStore((s) => s.candidates);
  const options = useAppStore((s) => s.matchOptions);
  const preference = useAppStore((s) => s.preference);
  const index = useInfraIndex();
  const { t } = useI18n();
  return useMemo(() => rateOnce(candidates, index, options, preference, t), [candidates, index, options, preference, t]);
}

/** The few worth choosing from (the rest is one tap away in the panel). */
export function useShownVariants(): Variant[] {
  const all = useVariants();
  const selectedId = useAppStore((s) => s.selectedCandidateId);
  return useMemo(() => shownVariants(all, selectedId), [all, selectedId]);
}
