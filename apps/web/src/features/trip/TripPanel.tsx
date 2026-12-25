import { useMemo, type ReactNode } from 'react';
import { Box, Button, ButtonBase, CircularProgress, IconButton, Typography, useMediaQuery } from '@mui/material';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import DownloadIcon from '@mui/icons-material/Download';
import EditIcon from '@mui/icons-material/Edit';
import SaveIcon from '@mui/icons-material/Save';
import { SURFACE_CLASSES, surfaceLabel, type RideStop, type SurfaceClass } from '@bce/geo';
import type { TFunction } from 'i18next';
import { useExportGpx, useSaveRoute } from '../../hooks/useRouteActions';
import { SendToPhone } from '../send/SendToPhone';
import { useCanSharePlan } from '../../hooks/usePlanSharing';
import { startRide, useCanRide } from '../../hooks/useRide';
import { useTrip, type Trip } from '../../hooks/useTrip';
import { useI18n } from '../../i18n';
import { fmtDuration, fmtInt, fmtKm } from '../../services/format';
import { shortName } from '../../services/places';
import { surfaceAt, surfaceLengths, openingHoursText, type TripPlaceType } from '../../services/tripTiles';
import { useAppStore, type ActiveRoute, type Waypoint } from '../../store/useAppStore';
import { FONT, FONT_HEAD } from '../../theme';
import { PLATE, PLATE_INK, TripProfile } from './TripProfile';

const HEAD = { fontFamily: FONT_HEAD, fontWeight: 800, lineHeight: 1 } as const;

/** Own name of a saved or imported route; a planned one is called by where it starts and ends. */
export function tripTitle(route: ActiveRoute, waypoints: Waypoint[], t: TFunction): string {
  if (route.kind !== 'calculated' || route.name !== t('planner.plannedName') || !waypoints.length) return route.name;
  const [a, b] = [shortName(waypoints[0].name), shortName(waypoints[waypoints.length - 1].name)];
  return waypoints.length === 1 || a === b ? t('trip.loop', { name: a }) : `${a} – ${b}`;
}

function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <Box>
      <Box sx={{ ...HEAD, fontSize: { xs: 28, md: 40 }, whiteSpace: 'nowrap' }}>{value}</Box>
      <Typography color="text.secondary" sx={{ fontSize: 14, mt: 0.25 }}>{label}</Typography>
    </Box>
  );
}

const SURFACE_FILL: Record<SurfaceClass, string> = {
  paved: 'var(--bce-ink)',
  gravel: PLATE,
  rough: 'repeating-linear-gradient(115deg, var(--bce-ink) 0 3px, var(--bce-paper) 3px 6px)',
  unknown: 'transparent',
};

function Surface({ trip }: { trip: Trip }) {
  const { t } = useI18n();
  const len = useMemo(() => surfaceLengths(trip.surface), [trip.surface]);
  const shown = SURFACE_CLASSES.filter((c) => len[c] >= 50);
  // only "not in OSM": nothing to say
  if (!shown.some((c) => c !== 'unknown')) return null;
  return (
    <Box data-testid="trip-surface" sx={{ px: 2, pb: 1.75 }}>
      <Box aria-hidden="true" sx={{ display: 'flex', gap: '2px', height: 12 }}>
        {shown.map((c) => <Box key={c} sx={{ flex: `${len[c]} 0 6px`, background: SURFACE_FILL[c], boxShadow: c === 'paved' ? 'none' : 'inset 0 0 0 1.5px var(--bce-ink)' }} />)}
      </Box>
      <Typography sx={{ mt: 0.75, fontSize: 14, lineHeight: 1.4, '&::first-letter': { textTransform: 'uppercase' } }}>
        {shown.map((c) => `${t(`trip.surface.${c}`)} ${fmtKm(len[c])}`).join(', ')}
      </Typography>
    </Box>
  );
}

interface RowData {
  id: string;
  d: number;
  name: string;
  detail: string;
  climb?: boolean;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function stopRow(s: RideStop<TripPlaceType>, t: TFunction, lang: 'cs' | 'en'): RowData {
  const kinds = [...new Set(s.places.map((p) => p.type))].map((k) => t(`trip.kind.${k}`));
  // hours belong to the named place, not to its neighbours
  const hours = s.main.opening_hours ? openingHoursText(s.main.opening_hours, lang) : s.main.group === 'food' ? t('trip.noHours') : null;
  const again = s.again.length ? t('trip.again', { at: s.again.map(fmtKm).join(', ') }) : null;
  return {
    id: s.main.id,
    d: s.d,
    name: s.main.name ?? capital(kinds[0]),
    detail: [...(s.main.name ? kinds : kinds.slice(1)), hours, again].filter(Boolean).join(', '),
  };
}

function useRows(trip: Trip): RowData[] {
  const { t, lang } = useI18n();
  const waypoints = useAppStore((s) => s.waypoints);
  return useMemo(() => {
    const total = trip.points[trip.points.length - 1].d;
    // the points in the planner belong to this route unless it is a file
    const ends = trip.route.kind === 'gpx' ? [] : waypoints;
    const asl = (e: number | null) => (e === null ? null : t('trip.asl', { m: fmtInt(e) }));
    const start = trip.points[0];
    const end = trip.points[trip.points.length - 1];
    const rows: RowData[] = trip.stops.map((s) => stopRow(s, t, lang));
    if (trip.climb) {
      const surface = surfaceAt(trip.surface, trip.climb.from + 1)?.surface;
      const on = surface && surface !== 'asphalt' ? t('trip.climbStart', { surface: surface.split(';').map((v) => surfaceLabel(v.trim(), lang)).join(', ') }) : null;
      rows.push({ id: 'climb', d: trip.climb.from, name: t('trip.climb'), climb: true, detail: [t('trip.climbDetail', { pct: Math.round(trip.climb.grade), m: Math.round((trip.climb.to - trip.climb.from) / 50) * 50 }), on].filter(Boolean).join(', ') });
    }
    if (trip.top) rows.push({ id: 'top', d: trip.top.d, name: t('trip.top'), detail: asl(trip.top.e)! });
    rows.sort((a, b) => a.d - b.d);
    return [
      { id: 'start', d: 0, name: ends[0] ? shortName(ends[0].name) : t('trip.start'), detail: [ends[0] && t('trip.start').toLowerCase(), asl(start.e)].filter(Boolean).join(', ') },
      ...rows,
      { id: 'end', d: total, name: ends.length ? shortName(ends[ends.length - 1].name) : t('trip.end'), detail: [ends.length > 0 && t('trip.end').toLowerCase(), asl(end.e)].filter(Boolean).join(', ') },
    ];
  }, [trip, waypoints, t, lang]);
}

function Stops({ trip }: { trip: Trip }) {
  const { t } = useI18n();
  const rows = useRows(trip);
  const at = useAppStore((s) => s.tripAt);
  const set = useAppStore((s) => s.set);
  const note = trip.loadingStops ? t('trip.loadingStops') : trip.stopsFailed ? t('trip.stopsFailed') : trip.stops.length ? null : t('trip.noStops');
  return (
    <Box component="section" aria-label={t('trip.stops')} data-testid="trip-stops">
      {rows.map((r) => {
        const on = at !== null && Math.abs(at - r.d) < 1;
        return (
          <ButtonBase
            key={r.id}
            onClick={() => set({ tripAt: r.d, ...(useAppStore.getState().sheet === 'full' ? { sheet: 'half' as const } : {}) })}
            aria-pressed={on}
            data-testid={`trip-row-${r.id}`}
            sx={{ fontFamily: FONT, display: 'flex', width: '100%', minHeight: 54, py: 0.75, pr: 2, pl: 1, gap: 1.5, textAlign: 'left', borderTop: '1px solid', borderColor: 'divider', bgcolor: on ? 'var(--bce-tint)' : 'transparent', '&:hover': { bgcolor: on ? 'var(--bce-tint)' : 'action.hover' }, '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 } }}
          >
            <Box component="span" sx={{ ...HEAD, fontSize: 21, width: 46, flexShrink: 0, textAlign: 'right' }}>{fmtKm(r.d).replace(/\skm$/, '')}</Box>
            <Box component="span" aria-hidden="true" sx={{ width: 16, height: 16, flexShrink: 0, ...(r.climb ? { bgcolor: PLATE, border: `2.5px solid ${PLATE_INK}`, transform: 'rotate(45deg)' } : { border: '4px solid var(--bce-red)', borderRadius: '50%' }) }} />
            <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
              <Box component="span" sx={{ ...HEAD, display: 'block', fontWeight: 700, fontSize: 22, lineHeight: 1.05 }}>{r.name}</Box>
              <Box component="span" sx={{ display: 'block', fontSize: 14, lineHeight: 1.3, color: 'text.secondary', overflowWrap: 'anywhere' }}>{r.detail}</Box>
            </Box>
          </ButtonBase>
        );
      })}
      {note && (
        <Typography color="text.secondary" role="status" sx={{ px: 2, py: 1.25, fontSize: 14, borderTop: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 1 }}>
          {trip.loadingStops && <CircularProgress size={14} color="inherit" />}
          {note}
        </Typography>
      )}
    </Box>
  );
}

/** Secondary action next to the main one: icon with a short label under it. */
function Small({ icon, label, name, onClick, testid }: { icon: ReactNode; label: string; name?: string; onClick: () => void; testid: string }) {
  return (
    <ButtonBase onClick={onClick} aria-label={name} data-testid={testid} sx={{ fontFamily: FONT, fontSize: 14, fontWeight: 600, flexDirection: 'column', gap: 0.25, minWidth: 60, minHeight: 56, '&:hover': { bgcolor: 'action.hover' }, '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 } }}>
      {icon}
      {label}
    </ButtonBase>
  );
}

/** One route: what it takes, where to stop, where it hurts. Opens over the panel it came from. */
export function TripPanel() {
  const { t } = useI18n();
  const desktop = useMediaQuery('(min-width:900px)');
  const trip = useTrip();
  const waypoints = useAppStore((s) => s.waypoints);
  const saved = useAppStore((s) => s.savedRoutes.some((r) => r.lines === s.activeRoute?.lines));
  const set = useAppStore((s) => s.set);
  const openPlanner = useAppStore((s) => s.openPlanner);
  const exportGpx = useExportGpx();
  const saveRoute = useSaveRoute();
  const canRide = useCanRide();
  const canShare = useCanSharePlan();
  if (!trip) return null;
  const close = () => set({ tripOpen: false });
  const title = tripTitle(trip.route, waypoints, t);
  // the link carries the plan, so only a calculated route can travel in it
  const toPhone = trip.route.kind === 'calculated' && canShare;
  const editable = trip.route.kind !== 'gpx' && waypoints.length > 0;
  return (
    <Box data-testid="trip-panel" sx={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <Box sx={{ px: 1, pt: { xs: 0, md: 1 }, pb: { xs: 1, md: 1.5 } }}>
        <Box sx={{ display: { xs: 'flex', md: 'block' }, alignItems: 'center' }}>
          {desktop ? (
            <Button size="small" startIcon={<ChevronLeftIcon />} onClick={close} data-testid="trip-back" sx={{ minHeight: 40 }}>{t('trip.back')}</Button>
          ) : (
            <IconButton aria-label={t('trip.back')} onClick={close} data-testid="trip-back" sx={{ width: 44, height: 44, flexShrink: 0 }}><ChevronLeftIcon /></IconButton>
          )}
          <Typography component="h1" data-testid="trip-title" sx={{ ...HEAD, px: { xs: 0, md: 1 }, fontSize: { xs: 28, md: 44 }, lineHeight: 0.96, overflowWrap: 'anywhere' }}>{title}</Typography>
        </Box>
        {trip.refs.length > 0 && (
          <Box sx={{ display: 'flex', gap: 0.75, px: 1, mt: { xs: 0.5, md: 1.25 } }} aria-label={t('trip.refs', { refs: trip.refs.join(', ') })} role="img" data-testid="trip-refs">
            {trip.refs.map((r) => <Box key={r} component="span" sx={{ ...HEAD, fontWeight: 700, fontSize: 17, px: 0.75, py: 0.25, bgcolor: PLATE, color: PLATE_INK, border: `1.5px solid ${PLATE_INK}`, borderRadius: '3px' }}>{r}</Box>)}
          </Box>
        )}
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1.5, px: 2, py: { xs: 1, md: 1.5 }, borderTop: '2px solid', borderColor: 'text.primary' }} data-testid="trip-stats">
        <Stat value={fmtKm(trip.distance)} label={t('trip.length')} />
        {trip.gain !== null && <Stat value={`${fmtInt(trip.gain)} m`} label={t('trip.gain')} />}
        <Stat value={`~${fmtDuration(trip.duration)}`} label={t('trip.time')} />
      </Box>
      {!desktop && (
        <Box sx={{ px: 2, pb: 1.5 }}>
          <TripProfile trip={trip} height={84} />
        </Box>
      )}
      <Surface trip={trip} />
      <Stops trip={trip} />
      {canRide ? (
        <Box sx={{ mt: 'auto', position: 'sticky', bottom: 0, zIndex: 1, display: 'flex', px: 1, py: 1.25, bgcolor: 'background.paper', borderTop: '2px solid', borderColor: 'text.primary' }}>
          <Small icon={<DownloadIcon />} label="GPX" name={t('trip.export')} onClick={exportGpx} testid="trip-export" />
          {trip.route.kind !== 'gpx' && !saved && <Small icon={<SaveIcon />} label={t('trip.save')} onClick={() => saveRoute(title)} testid="trip-save" />}
          {editable && <Small icon={<EditIcon />} label={t('trip.edit')} onClick={() => openPlanner(true)} testid="trip-edit" />}
          <Button variant="contained" endIcon={<ArrowForwardIcon />} onClick={startRide} data-testid="trip-ride" sx={{ ...HEAD, flex: 1, minHeight: 56, mx: 1, fontSize: 24 }}>{t('ride.start')}</Button>
        </Box>
      ) : (
        <Box sx={{ mt: 'auto', position: 'sticky', bottom: 0, zIndex: 1, display: 'flex', flexWrap: 'wrap', bgcolor: 'background.paper', borderTop: '2px solid', borderColor: 'text.primary', '& .MuiButton-root': { flex: 1, minHeight: { xs: 48, md: 54 }, borderRadius: 0, fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 21, whiteSpace: 'nowrap' } }}>
          {toPhone && <SendToPhone variant="contained" sx={{ flexBasis: '100% !important', minHeight: '60px !important', fontSize: '24px !important' }} />}
          <Button variant={toPhone ? 'text' : 'contained'} startIcon={<DownloadIcon />} onClick={exportGpx} data-testid="trip-export" sx={{ flexGrow: '1.4 !important' }}>{t('trip.export')}</Button>
          {trip.route.kind !== 'gpx' && !saved && <Button startIcon={<SaveIcon />} onClick={() => saveRoute(title)} data-testid="trip-save">{t('trip.save')}</Button>}
          {editable && <Button startIcon={<EditIcon />} onClick={() => openPlanner(true)} data-testid="trip-edit">{t('trip.edit')}</Button>}
        </Box>
      )}
    </Box>
  );
}

/** Desktop: the profile under the map. */
export function TripProfilePanel() {
  const trip = useTrip();
  if (!trip) return null;
  return (
    <Box component="section" sx={{ flexShrink: 0, px: 3, pt: 1.5, pb: 1, bgcolor: 'background.paper', borderTop: '2px solid', borderColor: 'text.primary' }}>
      <TripProfile trip={trip} height={130} />
    </Box>
  );
}
