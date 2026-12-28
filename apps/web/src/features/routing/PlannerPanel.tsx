import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Box, Button, ButtonBase, CircularProgress, IconButton, ListItemIcon, Menu, MenuItem, Tooltip, Typography } from '@mui/material';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import MoreIcon from '@mui/icons-material/MoreHoriz';
import PhoneIcon from '@mui/icons-material/PhoneIphone';
import RefreshIcon from '@mui/icons-material/Refresh';
import SaveIcon from '@mui/icons-material/SaveOutlined';
import ShareIcon from '@mui/icons-material/Share';
import SwapVertIcon from '@mui/icons-material/SwapVert';
import { elevationStats } from '@bce/geo';
import { ExposureBar, ExposureKey } from '../../components/ExposureBar';
import { Fold } from '../../components/Fold';
import { RouteStats } from '../../components/RouteStats';
import { useActiveAnalysis, useAppConfig } from '../../hooks/data';
import { useRoutePlanner } from '../../hooks/routePlanner';
import { startRide, useCanRide } from '../../hooks/useRide';
import { useCanSharePlan, useSharePlan } from '../../hooks/usePlanSharing';
import { useExportGpx, useSaveRoute } from '../../hooks/useRouteActions';
import { useTraffic } from '../../hooks/useTraffic';
import { useShownVariants, useVariants, type Variant } from '../../hooks/useVariants';
import { useI18n } from '../../i18n';
import { fmtDistance, fmtDuration, fmtKm, fmtPct } from '../../services/format';
import { unverifiedOsmBreakdown } from '../../services/osm';
import { profilePath } from '../../services/places';
import { carFreeShare, variantDifference, variantLabel } from '../../services/variant';
import { canRoute, isEditingPlan, useAppStore } from '../../store/useAppStore';
import { FONT, FONT_HEAD } from '../../theme';
import { PlanEditor } from './PlanEditor';
import { PhoneDialog } from '../send/SendToPhone';
import { RouteTrafficWarning } from './RouteTrafficWarning';
import { usePlanStatus } from './usePlanStatus';

const HEAD = { fontFamily: FONT_HEAD, fontWeight: 800, lineHeight: 1 } as const;
function Variants({ variants }: { variants: Variant[] }) {
  const { t } = useI18n();
  const selectedId = useAppStore((s) => s.selectedCandidateId);
  const { selectCandidate } = useRoutePlanner();
  const { data: traffic } = useTraffic();
  const [all, setAll] = useState(false);
  const best = useShownVariants();
  const shown = all ? variants : best;
  const chosen = variants.find((v) => v.c.id === selectedId);
  return (
    <Box data-testid="candidates" role="group" aria-label={t('planner.variants')}>
      {shown.map((v) => {
        const { c, gain, title, exposure } = v;
        const on = c.id === selectedId;
        const free = exposure && carFreeShare(exposure);
        const difference = chosen && !on ? variantDifference(v, chosen, t) : '';
        return (
          <Fragment key={c.id}>
            <ButtonBase
              onClick={() => selectCandidate(c)}
              aria-pressed={on}
              data-testid="candidate"
              sx={{
                fontFamily: FONT,
                display: 'block',
                width: '100%',
                minHeight: 60,
                px: 2,
                py: on ? 1.5 : 1.25,
                textAlign: 'left',
                bgcolor: on ? 'var(--bce-fill)' : 'transparent',
                color: 'text.primary',
                '&:hover': { bgcolor: on ? 'var(--bce-fill)' : 'action.hover' },
                '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 },
              }}
            >
              <Box component="span" sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
                <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
                  <Box component="span" sx={{ display: 'block', ...(on ? { ...HEAD, fontSize: 28 } : { fontSize: 16, fontWeight: 600, lineHeight: 1.25 }) }}>{title}</Box>
                  <Box component="span" sx={{ display: 'block', mt: on ? 0.5 : 0, fontSize: 16, lineHeight: 1.25, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                    <span data-testid="candidate-km">{fmtKm(c.distance)}</span>
                    {gain !== null && `, ${t('home.climb', { m: Math.round(gain) })}`}
                    {c.targetDistance ? `, ${t('planner.loopTarget', { km: fmtKm(c.targetDistance) })}` : ''}
                  </Box>
                </Box>
                <Box component="span" sx={{ ...HEAD, fontSize: on ? 44 : 24, whiteSpace: 'nowrap' }}>~{fmtDuration(v.duration)}</Box>
              </Box>
              {exposure && !on && <Box component="span" sx={{ display: 'flex', mt: 1 }}><ExposureBar lengths={exposure} thin /></Box>}
              {exposure && free && on && (
                <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 1.25 }}>
                  <ExposureBar lengths={exposure} />
                  <Box component="span" data-testid="candidate-car-free" sx={{ fontSize: 16, fontWeight: 600, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                    {t(free.atLeast ? 'cars.shareAtLeast' : 'cars.share', { pct: free.pct })}
                  </Box>
                </Box>
              )}
              {difference && <Box component="span" data-testid="candidate-difference" sx={{ display: 'block', mt: 0.5, fontSize: 16, lineHeight: 1.25, color: 'text.secondary' }}>{difference}</Box>}
              {traffic && <RouteTrafficWarning lines={[c.coordinates]} incidents={traffic.incidents} plain={on} />}
            </ButtonBase>
            {on && exposure && <Box sx={{ bgcolor: 'var(--bce-fill)', pb: 1 }}><ExposureKey lengths={exposure} /></Box>}
          </Fragment>
        );
      })}
      {shown.length < variants.length && (
        <Button fullWidth onClick={() => setAll(true)} data-testid="more-variants" sx={{ minHeight: 48, borderTop: '1px solid', borderColor: 'divider', borderRadius: 0 }}>
          {t('planner.moreVariants', { count: variants.length - shown.length })}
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
function Details({ selected }: { selected?: Variant }) {
  const { t } = useI18n();
  const open = useAppStore((s) => s.planDetails);
  const set = useAppStore((s) => s.set);
  const active = useAppStore((s) => s.activeRoute);
  const analysis = useActiveAnalysis();
  const elevation = useMemo(() => (active?.elevations ? elevationStats(active.elevations) : null), [active?.elevations]);
  const osm = useMemo(() => (open && active?.kind === 'calculated' ? unverifiedOsmBreakdown(active, analysis) : null), [open, active, analysis]);
  return (
    <Fold id="plan-details" title={t('planner.details')} open={open} onToggle={() => set(open ? { planDetails: false } : { planDetails: true, sheet: 'full' })} testid="plan-details-toggle" quiet>
      <Box sx={{ px: 2, pb: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        {analysis && <RouteStats analysis={analysis} elevation={elevation} compact />}
        {selected && (
          <Box>
            <Typography variant="body2" sx={{ mb: 1 }}>{t('cars.note')}</Typography>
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

/** Save and share at hand, the less frequent things under "Další". */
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
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [phone, setPhone] = useState(false);
  const item = (icon: ReactNode, label: string, run: () => void, testid: string) => (
    <MenuItem onClick={() => { setAnchor(null); run(); }} data-testid={testid} sx={{ minHeight: 48 }}>
      <ListItemIcon>{icon}</ListItemIcon>
      {label}
    </MenuItem>
  );
  return (
    <Box sx={{ display: 'flex', borderTop: '1px solid', borderColor: 'divider', '& .MuiButton-root': { flex: 1, minHeight: 52, fontSize: 16, borderRadius: 0, whiteSpace: 'nowrap' } }}>
      <Button startIcon={saved ? <CheckIcon /> : <SaveIcon />} onClick={() => saveRoute()} disabled={saved} data-testid="planner-save">{t(saved ? 'planner.savedDone' : 'planner.save')}</Button>
      {canShare && <Button startIcon={<ShareIcon />} onClick={sharePlan} title={t('planner.shareTip')} data-testid="planner-share">{t('planner.shareShort')}</Button>}
      <Button startIcon={<MoreIcon />} onClick={(e) => setAnchor(e.currentTarget)} aria-haspopup="menu" aria-expanded={!!anchor} data-testid="planner-more">{t('planner.more')}</Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        {canShare && !canRide && item(<PhoneIcon />, t('phone.send'), () => setPhone(true), 'send-to-phone')}
        {several && item(<SwapVertIcon />, t('planner.reverse'), reverse, 'planner-reverse')}
        {item(<DownloadIcon />, t('planner.export'), exportGpx, 'planner-export')}
        {item(<CloseIcon />, t('planner.clearPlan'), clear, 'planner-clear')}
      </Menu>
      {phone && <PhoneDialog onClose={() => setPhone(false)} />}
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
  const variants = useVariants();
  const more = useAppStore((s) => s.loops === 'coming');
  const selected = variants.find((x) => x.c.id === selectedId);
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
          {own?.strictAsphalt && <Typography sx={{ px: 2 }} variant="caption">{t('urban.verified')}</Typography>}
          {own?.urbanHour && <Box sx={{ px: 2, py: 1 }} data-testid="urban-schedule">
            <Typography variant="subtitle2">{t('urban.hour', { minutes: own.urbanHour.budget })} · {t('urban.time', { minutes: own.urbanHour.riding })}</Typography>
            <Typography variant="body2">{[t('home.kind.home'), ...own.urbanHour.stops, t('home.kind.home')].join(' → ')}</Typography>
          </Box>}
          {variants.length > 0 && <Variants variants={variants} />}
          {more && (
            <Box role="status" data-testid="more-loops" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, minHeight: 52, borderTop: '1px solid', borderColor: 'divider', fontSize: 16 }}>
              <CircularProgress size={18} />
              {t('planner.st.moreLoops')}
            </Box>
          )}
          {own && <Profile elevations={own.elevations} />}
        </>
      )}
      {ready && canRide && (!editing || !auto) && (
        <Button fullWidth endIcon={<ArrowForwardIcon />} onClick={openTrip} data-testid="planner-trip" sx={{ flexShrink: 0, minHeight: 52, px: 2, justifyContent: 'space-between', fontSize: 16, borderTop: '1px solid', borderColor: 'divider', borderRadius: 0 }}>{t('planner.openTrip')}</Button>
      )}
      {ready && (!editing || !auto) && <Actions />}
      {ready && (!editing || !auto) && <Details selected={selected} />}
      {(auto ? routable : ready) && (
        <Box data-testid="planner-actions" sx={{ mt: 'auto', position: 'sticky', bottom: 0, zIndex: 2, display: 'flex', gap: 1, px: 2, py: 1.25, bgcolor: 'background.paper', borderTop: '1px solid', borderColor: 'divider' }}>
          {auto && editing ? (
            <>
              <Button variant="outlined" onClick={clear} data-testid="planner-clear" sx={{ minHeight: 56 }}>{t('planner.clear')}</Button>
              <Button variant="contained" onClick={() => set({ planEdit: false })} data-testid="plan-done" sx={{ ...big, flex: 1 }}>{t('planner.showRoute')}</Button>
            </>
          ) : (
            <>
              {auto && <Button onClick={() => set({ planEdit: true })} data-testid="plan-edit" sx={{ minHeight: 56, px: 2, fontSize: 16 }}>{t('trip.edit')}</Button>}
              {!ready && !busy ? (
                <Button variant="contained" startIcon={<RefreshIcon />} onClick={() => calculate()} disabled={!config?.routing.available} data-testid="calculate-route" sx={{ ...big, flex: 1 }}>{t('planner.recalc')}</Button>
              ) : (
                <>
                  {auto && variants.length > 0 && !busy && (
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
