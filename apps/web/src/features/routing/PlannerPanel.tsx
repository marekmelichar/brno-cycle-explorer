import { useMemo, useState } from 'react';
import { Box, Button, ButtonBase, CircularProgress, IconButton, Tooltip, Typography } from '@mui/material';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import RefreshIcon from '@mui/icons-material/Refresh';
import SaveIcon from '@mui/icons-material/SaveOutlined';
import ShareIcon from '@mui/icons-material/Share';
import SwapVertIcon from '@mui/icons-material/SwapVert';
import type { RouteCandidate } from '@bce/shared';
import { analyzeRoute, elevationStats, scoreRoute, type RouteAnalysis, type RouteScore } from '@bce/geo';
import { Fold } from '../../components/Fold';
import { RouteStats } from '../../components/RouteStats';
import { useActiveAnalysis, useAppConfig, useInfraIndex } from '../../hooks/data';
import { useRoutePlanner } from '../../hooks/routePlanner';
import { startRide, useCanRide } from '../../hooks/useRide';
import { useCanSharePlan, useSharePlan } from '../../hooks/usePlanSharing';
import { useExportGpx, useSaveRoute } from '../../hooks/useRouteActions';
import { useTraffic } from '../../hooks/useTraffic';
import { useI18n } from '../../i18n';
import { fmtDistance, fmtDuration, fmtKm, fmtPct } from '../../services/format';
import { unverifiedOsmBreakdown } from '../../services/osm';
import { profilePath, rideTime } from '../../services/places';
import { variantBadges, variantLabel, variantTitle } from '../../services/variant';
import { canRoute, isEditingPlan, useAppStore } from '../../store/useAppStore';
import { FONT, FONT_HEAD } from '../../theme';
import { PlanEditor } from './PlanEditor';
import { SendToPhone } from '../send/SendToPhone';
import { RouteTrafficWarning } from './RouteTrafficWarning';
import { usePlanStatus } from './usePlanStatus';

const HEAD = { fontFamily: FONT_HEAD, fontWeight: 800, lineHeight: 1 } as const;
/** More choices than this do not help; the rest is one tap away. */
const SHOWN_VARIANTS = 3;

interface Scored {
  c: RouteCandidate;
  analysis: RouteAnalysis | null;
  score: RouteScore | null;
  gain: number | null;
  title: string;
}

function useScored(): Scored[] {
  const candidates = useAppStore((s) => s.candidates);
  const matchOptions = useAppStore((s) => s.matchOptions);
  const preference = useAppStore((s) => s.preference);
  const index = useInfraIndex();
  const { t } = useI18n();
  return useMemo(() => {
    const minDist = Math.min(...candidates.map((c) => c.distance));
    const list = candidates.map((c) => {
      const analysis = index ? analyzeRoute([c.coordinates], index, matchOptions) : null;
      const gain = c.elevation ? elevationStats(c.elevation)?.gain ?? null : null;
      const score = analysis ? scoreRoute(analysis, preference, { elevationGain: gain, shortestDistance: minDist }) : null;
      return { c, analysis, score, gain };
    });
    const badges = variantBadges(list.map(({ c, gain }) => ({ id: c.id, distance: c.distance, gain, noise: c.noise })));
    return list.map((x) => ({ ...x, title: variantTitle(x.c, badges.get(x.c.id) ?? [], t) })).sort((a, b) => (b.score?.score ?? 0) - (a.score?.score ?? 0));
  }, [candidates, index, matchOptions, preference, t]);
}

function Variants({ scored }: { scored: Scored[] }) {
  const { t } = useI18n();
  const selectedId = useAppStore((s) => s.selectedCandidateId);
  const { selectCandidate } = useRoutePlanner();
  const { data: traffic } = useTraffic();
  const [all, setAll] = useState(false);
  const shown = all || scored.findIndex((x) => x.c.id === selectedId) >= SHOWN_VARIANTS ? scored : scored.slice(0, SHOWN_VARIANTS);
  return (
    <Box data-testid="candidates" role="group" aria-label={t('planner.variants')}>
      {shown.map(({ c, gain, title }) => {
        const on = c.id === selectedId;
        return (
          <ButtonBase
            key={c.id}
            onClick={() => selectCandidate(c)}
            aria-pressed={on}
            data-testid="candidate"
            sx={{
              fontFamily: FONT,
              display: 'flex',
              width: '100%',
              minHeight: 60,
              px: 2,
              py: 0.75,
              gap: 1.5,
              textAlign: 'left',
              borderTop: '1px solid',
              borderColor: 'divider',
              bgcolor: on ? 'primary.main' : 'transparent',
              color: on ? 'primary.contrastText' : 'text.primary',
              '&:hover': { bgcolor: on ? 'primary.main' : 'action.hover' },
              '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 },
            }}
          >
            <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
              <Box component="span" sx={{ display: 'block', fontSize: 16, fontWeight: 700, lineHeight: 1.25 }}>{title}</Box>
              <Box component="span" sx={{ display: 'block', fontSize: 16, lineHeight: 1.25, fontVariantNumeric: 'tabular-nums' }}>
                <span data-testid="candidate-km">{fmtKm(c.distance)}</span>
                {gain !== null && `, ${t('home.climb', { m: Math.round(gain) })}`}
                {c.targetDistance ? `, ${t('planner.loopTarget', { km: fmtKm(c.targetDistance) })}` : ''}
              </Box>
              {traffic && <RouteTrafficWarning lines={[c.coordinates]} incidents={traffic.incidents} plain={on} />}
            </Box>
            <Box component="span" sx={{ ...HEAD, fontSize: 28, whiteSpace: 'nowrap' }}>~{fmtDuration(rideTime(c.distance))}</Box>
          </ButtonBase>
        );
      })}
      {shown.length < scored.length && (
        <Button fullWidth onClick={() => setAll(true)} data-testid="more-variants" sx={{ minHeight: 48, borderTop: '1px solid', borderColor: 'divider', borderRadius: 0 }}>
          {t('planner.moreVariants', { count: scored.length - shown.length })}
        </Button>
      )}
    </Box>
  );
}

function Profile({ elevations }: { elevations: Array<number | null> | null }) {
  const { t } = useI18n();
  const path = useMemo(() => profilePath(elevations, 300, 48), [elevations]);
  const stats = useMemo(() => (elevations ? elevationStats(elevations) : null), [elevations]);
  if (!path || !stats) return null;
  return (
    <Box sx={{ px: 2, pt: 1.25, pb: 1, borderTop: '1px solid', borderColor: 'divider' }}>
      <svg role="img" aria-label={t('planner.profile', { min: Math.round(stats.min), max: Math.round(stats.max) })} width="100%" height={52} viewBox="0 -2 300 52" preserveAspectRatio="none" style={{ display: 'block' }}>
        <path d={`${path}L300 50L0 50Z`} fill="var(--bce-tint)" />
        <path d={path} fill="none" stroke="var(--bce-red)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
      </svg>
    </Box>
  );
}

/** Everything behind the choice: score, city records, noise, OSM classes. Folded, for the curious. */
function Details({ selected }: { selected?: Scored }) {
  const { t } = useI18n();
  const open = useAppStore((s) => s.planDetails);
  const set = useAppStore((s) => s.set);
  const active = useAppStore((s) => s.activeRoute);
  const analysis = useActiveAnalysis();
  const elevation = useMemo(() => (active?.elevations ? elevationStats(active.elevations) : null), [active?.elevations]);
  const osm = useMemo(() => (open && active?.kind === 'calculated' ? unverifiedOsmBreakdown(active, analysis) : null), [open, active, analysis]);
  return (
    <Fold id="plan-details" title={t('planner.details')} open={open} onToggle={() => set(open ? { planDetails: false } : { planDetails: true, sheet: 'full' })} testid="plan-details-toggle">
      <Box sx={{ px: 2, pb: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        {analysis && <RouteStats analysis={analysis} elevation={elevation} compact />}
        {selected && (
          <Box>
            <Typography variant="body2">{t('planner.withRecord', { pct: fmtPct(selected.score?.infraShare ?? 0), variant: variantLabel(selected.c, t) })}</Typography>
            {selected.c.noise && <Typography variant="body2" data-testid="candidate-noise">{t('planner.noise', { quiet: fmtPct(selected.c.noise.quietShare), loud: fmtPct(selected.c.noise.loudShare) })}</Typography>}
          </Box>
        )}
        {selected?.score && (
          <Typography variant="body2" color="text.secondary">
            {t('planner.score', { v: Math.round(selected.score.score) })}. {t(`score.${selected.score.explanation}`)}{t('planner.scoreNote')}
          </Typography>
        )}
        {osm && osm.length > 0 && (
          <Box data-testid="osm-breakdown">
            <Typography variant="overline" color="text.secondary" component="h2">{t('planner.osmTitle')}</Typography>
            {osm.map((b) => (
              <Box key={b.cls} sx={{ display: 'flex' }}>
                <Typography variant="body2" sx={{ flex: 1 }}>{b.label}</Typography>
                <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>{fmtDistance(b.length)}</Typography>
              </Box>
            ))}
            <Typography variant="body2" color="text.secondary">{t('planner.osmNote')}</Typography>
          </Box>
        )}
      </Box>
    </Fold>
  );
}

/** Less frequent things to do with the finished route. */
function Actions() {
  const { t } = useI18n();
  const exportGpx = useExportGpx();
  const saveRoute = useSaveRoute();
  const sharePlan = useSharePlan();
  const canShare = useCanSharePlan();
  const canRide = useCanRide();
  const reverse = useAppStore((s) => s.reverseWaypoints);
  const clear = useAppStore((s) => s.clearPlanner);
  const several = useAppStore((s) => s.plannerMode === 'auto' && s.waypoints.length >= 2);
  const saved = useAppStore((s) => s.savedRoutes.some((r) => r.lines === s.activeRoute?.lines));
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', px: 1, py: 0.5, borderTop: '1px solid', borderColor: 'divider', '& .MuiButton-root': { minHeight: 48, px: 1 } }}>
      {several && <Button startIcon={<SwapVertIcon />} onClick={reverse} data-testid="planner-reverse">{t('planner.reverse')}</Button>}
      {!saved && <Button startIcon={<SaveIcon />} onClick={() => saveRoute()} data-testid="planner-save">{t('planner.save')}</Button>}
      {canShare && !canRide && <SendToPhone />}
      {canShare && <Button startIcon={<ShareIcon />} onClick={sharePlan} title={t('planner.shareTip')} data-testid="planner-share">{t('planner.share')}</Button>}
      <Button startIcon={<DownloadIcon />} onClick={exportGpx} data-testid="planner-export">{t('planner.export')}</Button>
      <Button startIcon={<CloseIcon />} onClick={clear} data-testid="planner-clear">{t('planner.clearPlan')}</Button>
    </Box>
  );
}

/** The route: which way and how long. Points and options hide behind "Upravit", numbers behind "Podrobnosti". */
export function PlannerPanel() {
  const { t } = useI18n();
  const { data: config } = useAppConfig();
  const editing = useAppStore(isEditingPlan);
  const routable = useAppStore(canRoute);
  const auto = useAppStore((s) => s.plannerMode === 'auto');
  const selectedId = useAppStore((s) => s.selectedCandidateId);
  const set = useAppStore((s) => s.set);
  const openTrip = useAppStore((s) => s.openTrip);
  const clear = useAppStore((s) => s.clearPlanner);
  const { calculate } = useRoutePlanner();
  const { busy, own } = usePlanStatus();
  const scored = useScored();
  const selected = scored.find((x) => x.c.id === selectedId);
  const ready = !!own && !busy;
  const canRide = useCanRide();
  const big = { minHeight: 56, fontFamily: FONT_HEAD, fontWeight: 800, fontSize: 24, whiteSpace: 'nowrap' } as const;

  return (
    <Box data-testid="planner-panel" sx={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      {editing ? (
        <PlanEditor />
      ) : busy ? (
        <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, minHeight: 120, borderTop: '1px solid', borderColor: 'divider' }}>
          <CircularProgress size={22} />
          {t('planner.st.calculating')}
        </Box>
      ) : (
        <>
          {scored.length > 0 && <Variants scored={scored} />}
          {own && <Profile elevations={own.elevations} />}
        </>
      )}
      {ready && canRide && (!editing || !auto) && (
        <Button fullWidth endIcon={<ArrowForwardIcon />} onClick={openTrip} data-testid="planner-trip" sx={{ flexShrink: 0, minHeight: 52, px: 2, justifyContent: 'space-between', fontSize: 16, borderTop: '1px solid', borderColor: 'divider', borderRadius: 0 }}>{t('planner.openTrip')}</Button>
      )}
      {ready && (!editing || !auto) && <Actions />}
      {ready && (!editing || !auto) && <Details selected={selected} />}
      {(auto ? routable : ready) && (
        <Box data-testid="planner-actions" sx={{ mt: 'auto', position: 'sticky', bottom: 0, zIndex: 2, display: 'flex', gap: 1, px: 2, py: 1.25, bgcolor: 'background.paper', borderTop: '2px solid', borderColor: 'text.primary' }}>
          {auto && editing ? (
            <>
              <Button variant="outlined" onClick={clear} data-testid="planner-clear" sx={{ minHeight: 56 }}>{t('planner.clear')}</Button>
              <Button variant="contained" onClick={() => set({ planEdit: false })} data-testid="plan-done" sx={{ ...big, flex: 1 }}>{t('planner.showRoute')}</Button>
            </>
          ) : (
            <>
              {auto && <Button variant="outlined" onClick={() => set({ planEdit: true })} data-testid="plan-edit" sx={{ minHeight: 56, px: 2 }}>{t('trip.edit')}</Button>}
              {!ready && !busy ? (
                <Button variant="contained" startIcon={<RefreshIcon />} onClick={() => calculate()} disabled={!config?.routing.available} data-testid="calculate-route" sx={{ ...big, flex: 1 }}>{t('planner.recalc')}</Button>
              ) : (
                <>
                  {auto && scored.length > 0 && !busy && (
                    <Tooltip title={t('planner.recalc')}>
                      <IconButton aria-label={t('planner.recalc')} onClick={() => calculate()} data-testid="calculate-route" sx={{ width: 48, height: 56 }}><RefreshIcon /></IconButton>
                    </Tooltip>
                  )}
                  {canRide ? (
                    <Button variant="contained" endIcon={<ArrowForwardIcon />} onClick={startRide} disabled={!ready} data-testid="planner-ride" sx={{ ...big, flex: 1 }}>{t('ride.start')}</Button>
                  ) : (
                    <Button variant="contained" endIcon={<ArrowForwardIcon />} onClick={openTrip} disabled={!ready} data-testid="planner-trip" sx={{ ...big, flex: 1 }}>{t('planner.openTrip')}</Button>
                  )}
                </>
              )}
            </>
          )}
        </Box>
      )}
    </Box>
  );
}
