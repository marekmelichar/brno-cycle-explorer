import { useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { pointsOnRoute } from '@bce/geo';
import type { LngLat, TrafficIncident } from '@bce/shared';
import { roadName } from '../map/MapLegends';
import { fmtKm } from '../../services/format';
import { useI18n } from '../../i18n';

/** A reported incident counts as "on the route" within this distance of the line (road width + GPS). */
export const ON_ROUTE_M = 30;
const SHOWN = 3;

/**
 * Closures, accidents and on-road hazards reported along a route variant, in riding order, e.g.
 * "Uzavírka · Křenová (2,4 km)". Nothing is rendered when the route is clear.
 */
export function RouteTrafficWarning({ lines, incidents, plain }: { lines: LngLat[][]; incidents: TrafficIncident[]; /** Colour of the text around, on a filled background. */ plain?: boolean }) {
  const { t } = useI18n();
  const hits = useMemo(() => pointsOnRoute(lines, incidents, ON_ROUTE_M), [lines, incidents]);
  if (!hits.length) return null;
  // closures first: they may mean a detour; then by order along the route
  const order = { closure: 0, accident: 1, hazard: 2 } as const;
  const sorted = [...hits].sort((a, b) => order[a.item.kind] - order[b.item.kind] || a.along - b.along);
  const items = sorted.slice(0, SHOWN).map((h) =>
    t('planner.trafficItem', { kind: t(`traffic.kind.${h.item.kind}`), place: roadName(h.item.street) || t('planner.trafficNoStreet'), km: fmtKm(h.along) }),
  );
  const more = sorted.length - SHOWN;
  return (
    <Box
      data-testid="candidate-traffic"
      sx={{ display: 'flex', gap: 0.5, alignItems: 'flex-start', mt: 0.5, color: plain ? 'inherit' : sorted[0].item.kind === 'hazard' ? 'warning.main' : 'error.main' }}
    >
      <WarningAmberIcon sx={{ fontSize: 16, mt: '1px' }} aria-hidden="true" />
      <Typography variant="body2" component="div" sx={{ fontWeight: 600 }}>
        {t('planner.trafficOnRoute', { list: items.join('; ') })}
        {more > 0 && ` ${t('planner.trafficMore', { count: more })}`}
      </Typography>
    </Box>
  );
}
