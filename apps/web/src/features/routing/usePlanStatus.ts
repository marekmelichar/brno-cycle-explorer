import { useAppConfig } from '../../hooks/data';
import { useRoutePlanner } from '../../hooks/routePlanner';
import { useI18n } from '../../i18n';
import { lineLength } from '@bce/geo';
import { fmtDuration, fmtKm } from '../../services/format';
import { rideTime, shortName } from '../../services/places';
import { canRoute, isLoopPlan, useAppStore } from '../../store/useAppStore';

/** Heading of the planner and one line under it: what to do next, or how long the route is. */
export function usePlanStatus() {
  const { t } = useI18n();
  const { data: config } = useAppConfig();
  const { calculating } = useRoutePlanner();
  const { waypoints, roundTrip, plannerMode, routeDirty, activeRoute, loops } = useAppStore();
  const available = !!config?.routing.available;
  const auto = plannerMode === 'auto';
  // the first loop can be used while the others are being calculated
  // a change waits a moment for further taps before it is sent
  const busy = auto && ((calculating && !loops) || (routeDirty && available && canRoute({ waypoints, roundTrip })));
  const own = activeRoute && activeRoute.kind !== 'gpx' && (auto ? activeRoute.kind === 'calculated' : activeRoute.kind === 'manual') ? activeRoute : null;

  let title = t('tabs.planner');
  if (auto && canRoute({ waypoints, roundTrip })) {
    const [a, b] = [shortName(waypoints[0].name), shortName(waypoints[waypoints.length - 1].name)];
    title = roundTrip || waypoints.length === 1 || a === b ? t('trip.loop', { name: a }) : `${a} – ${b}`;
  }

  const distance = own ? own.engineDistance ?? own.lines.reduce((sum, l) => sum + lineLength(l), 0) : null;
  const status = busy
    ? t(isLoopPlan({ waypoints, roundTrip }) ? 'planner.st.loops' : 'planner.st.calculating')
    : auto && waypoints.length === 0
      ? t(roundTrip ? 'planner.st.tapLoop' : 'planner.st.tapStart')
      : auto && !canRoute({ waypoints, roundTrip })
        ? t('planner.st.tapEnd')
        : distance !== null
          ? `${fmtKm(distance)} · ~${fmtDuration(rideTime(distance))}`
          : !auto
            ? t('planner.modeManual')
            : t(available ? 'planner.st.none' : 'planner.st.unavailable');
  return { title, status, busy, own };
}
