import { useCallback, useEffect, useMemo } from 'react';
import { computeProgress, gameLengths, mergeRidden, riddenFromAnalysis, type GameProgress, type RouteAnalysis } from '@bce/geo';
import { useActiveAnalysis, useInfrastructure } from './data';
import { useAppStore, type ActiveRoute } from '../store/useAppStore';
import { useGameStore } from '../store/useGameStore';
import { useNotify } from '../components/Notifier';
import i18n from '../i18n';
import { fmtKm } from '../services/format';

/** Progress over the current dataset (null until the infrastructure is loaded). */
export function useGameProgress(): GameProgress | null {
  const { data } = useInfrastructure();
  const ridden = useGameStore((s) => s.ridden);
  return useMemo(() => (data && data.data.features.length ? computeProgress(data.data.features, ridden) : null), [data, ridden]);
}

export function routeKey(r: ActiveRoute, a: RouteAnalysis): string {
  const p = r.lines[0]?.[0];
  return `${r.kind}|${p ? `${p[0].toFixed(5)},${p[1].toFixed(5)}` : '-'}|${Math.round(a.totalLength)}`;
}

/** Credits the active route; returns false when it was already credited or there is nothing to credit. */
export function useCreditActiveRoute() {
  const { data } = useInfrastructure();
  const analysis = useActiveAnalysis();
  const active = useAppStore((s) => s.activeRoute);
  const notify = useNotify();
  const credited = useGameStore((s) => (active && analysis ? s.rides.some((r) => r.key === routeKey(active, analysis)) : false));

  const credit = useCallback(
    (opts: { silentIfNothing?: boolean } = {}) => {
      if (!data || !active || !analysis) return false;
      const key = routeKey(active, analysis);
      const g = useGameStore.getState();
      if (g.rides.some((r) => r.key === key)) return false;
      const features = data.data.features;
      const before = computeProgress(features, g.ridden);
      const res = mergeRidden(g.ridden, riddenFromAnalysis(analysis), gameLengths(features));
      const after = computeProgress(features, res.ridden);
      g.set({
        ridden: res.ridden,
        rides: [
          { key, name: active.name, kind: active.kind, at: new Date().toISOString(), newMetres: res.newMetres, newFeatures: res.newFeatures.length },
          ...g.rides,
        ].slice(0, 50),
      });
      const t = i18n.t.bind(i18n);
      if (res.newMetres < 1) {
        if (!opts.silentIfNothing) notify(t('game.creditNothing'), 'info');
        return true;
      }
      notify(t('game.credited', { km: fmtKm(res.newMetres), xp: after.xp - before.xp, n: res.newFeatures.length }), 'success');
      if (after.level > before.level) notify(t('game.levelUp', { level: after.level }), 'success');
      for (const b of after.badges) {
        if (b.earned && !before.badges.find((x) => x.id === b.id)?.earned) notify(t('game.badgeEarned', { name: t(`game.badges.${b.id}.name`) }), 'success');
      }
      return true;
    },
    [data, active, analysis, notify],
  );
  return { credit, canCredit: !!(data && active && analysis && analysis.totalLength > 0), credited };
}

/** Imported GPX tracks count as rides: credit them automatically while game mode is on. */
export function useGameAutoCredit() {
  const gameMode = useGameStore((s) => s.gameMode);
  const auto = useGameStore((s) => s.autoCreditGpx);
  const active = useAppStore((s) => s.activeRoute);
  const { credit, canCredit, credited } = useCreditActiveRoute();
  useEffect(() => {
    if (gameMode && auto && active?.kind === 'gpx' && canCredit && !credited) credit({ silentIfNothing: true });
  }, [gameMode, auto, active, canCredit, credited, credit]);
}
