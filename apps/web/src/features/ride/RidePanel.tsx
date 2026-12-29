import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, IconButton, Typography, useMediaQuery } from '@mui/material';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import RouteIcon from '@mui/icons-material/AltRoute';
import type { TFunction } from 'i18next';
import { useRideTracking, useWakeLock, endRide } from '../../hooks/useRide';
import { roundMetres, useNavigation, useReroute, type Navigation } from '../../hooks/useNavigation';
import { useTrip, type Trip } from '../../hooks/useTrip';
import { useI18n } from '../../i18n';
import { fmtDuration, fmtInt, fmtKm } from '../../services/format';
import { rideTime, routeDestination } from '../../services/places';
import { remaining, type Ride } from '../../services/ride';
import { useAppStore } from '../../store/useAppStore';
import { FONT_HEAD } from '../../theme';
import { RideSaver } from './RideSaver';
import { TurnIcon } from './TurnIcon';
import { PLATE, PLATE_INK } from '../trip/TripProfile';

const HEAD = { fontFamily: FONT_HEAD, fontWeight: 800, lineHeight: 1 } as const;
const H = 72;

/** The whole ride at a glance: the part behind is faded, steep climbs are yellow. */
function RideProfile({ trip, d }: { trip: Trip; d: number | null }) {
  const { points, steep } = trip;
  const chart = useMemo(() => {
    const e = points.map((x) => x.e).filter((v): v is number => v !== null);
    if (e.length < 2) return null;
    const lo = Math.min(...e);
    // at least 60 m of range, so a flat ride does not look like a mountain stage
    const range = Math.max(60, Math.max(...e) - lo);
    const total = points[points.length - 1].d;
    const y = (v: number) => H - 6 - ((v - lo) / range) * (H - 14);
    const path = (list: typeof points) => list.filter((q) => q.e !== null).map((q, i) => `${i ? 'L' : 'M'}${((q.d / total) * 100).toFixed(2)} ${y(q.e!).toFixed(1)}`).join('');
    return { total, y, line: path(points), steep: steep.map((r) => path(points.filter((q) => q.d >= r.from && q.d <= r.to))).join('') };
  }, [points, steep]);
  if (!chart) return null;
  const x = d === null ? null : (d / chart.total) * 100;
  const e = d === null ? null : points.reduce((a, b) => (Math.abs(b.d - d) < Math.abs(a.d - d) ? b : a)).e;
  const stroke = { fill: 'none', vectorEffect: 'non-scaling-stroke' } as const;
  return (
    <Box aria-hidden="true" data-testid="ride-profile" sx={{ position: 'relative', height: H, mt: 1.5 }}>
      <svg width="100%" height={H} viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" style={{ display: 'block' }}>
        <path d={`${chart.line}L100 ${H}L0 ${H}Z`} fill="var(--bce-tint)" />
        <path d={chart.line} {...stroke} stroke="var(--bce-red)" strokeWidth={3} />
        {chart.steep && <path d={chart.steep} {...stroke} stroke={PLATE_INK} strokeWidth={8} />}
        {chart.steep && <path d={chart.steep} {...stroke} stroke={PLATE} strokeWidth={4.5} />}
        {x !== null && <rect x={0} y={0} width={x} height={H} fill="var(--bce-paper)" fillOpacity={0.65} />}
      </svg>
      {x !== null && (
        <>
          <Box sx={{ position: 'absolute', left: `${x}%`, top: 0, bottom: 0, width: 2, ml: '-1px', bgcolor: 'text.primary' }} />
          {e !== null && <Box sx={{ position: 'absolute', left: `${x}%`, top: chart.y(e), width: 16, height: 16, m: '-8px', borderRadius: '50%', bgcolor: 'text.primary', border: '2px solid var(--bce-paper)' }} />}
        </>
      )}
    </Box>
  );
}

const metres = (m: number) => (m < 975 ? `${roundMetres(m)} m` : fmtKm(m));

/** The next turn: which way, how far and into which street. */
function NextTurn({ nav }: { nav: Navigation }) {
  const { t } = useI18n();
  const { turn, distance, way, then } = nav;
  return (
    <Box data-testid="ride-turn" sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
      <TurnIcon turn={turn} size={84} label={t(`ride.turn.${turn.kind}`, { n: turn.exit })} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box data-testid="ride-turn-distance" sx={{ ...HEAD, fontSize: 'clamp(48px, 17vw, 68px)', lineHeight: 0.95, whiteSpace: 'nowrap' }}>{distance < 15 ? t('ride.now') : metres(distance)}</Box>
        {way && <Box data-testid="ride-turn-way" sx={{ fontSize: 22, fontWeight: 700, lineHeight: 1.15, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{way}</Box>}
      </Box>
      {then && (
        <Box data-testid="ride-turn-then" sx={{ textAlign: 'center', fontSize: 15, fontWeight: 600, lineHeight: 1.2 }}>
          {t('ride.then')}
          <TurnIcon turn={then} size={40} label={t(`ride.turn.${then.kind}`, { n: then.exit })} />
        </Box>
      )}
    </Box>
  );
}

/** Phones: the turn and what is left in one row, the rest of the screen is the map. */
function CompactRow({ next, to, distance }: { next: Navigation | null; to: string; distance: number }) {
  const { t } = useI18n();
  const time = `~${fmtDuration(rideTime(distance))}`;
  if (!next)
    return (
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 1.5 }}>
        <Typography component="h1" color="text.secondary" noWrap sx={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 600 }}>{to}</Typography>
        <Box data-testid="ride-left" sx={{ ...HEAD, fontSize: 40, whiteSpace: 'nowrap' }}>{fmtKm(distance)}</Box>
        <Box data-testid="ride-time" sx={{ ...HEAD, fontSize: 24, whiteSpace: 'nowrap' }}>{time}</Box>
      </Box>
    );
  const { turn, then, way } = next;
  return (
    <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.5 }}>
      <Box data-testid="ride-turn" sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <TurnIcon turn={turn} size={60} label={t(`ride.turn.${turn.kind}`, { n: turn.exit })} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box data-testid="ride-turn-distance" sx={{ ...HEAD, fontSize: 40, whiteSpace: 'nowrap' }}>{next.distance < 15 ? t('ride.now') : metres(next.distance)}</Box>
            {then && <Box data-testid="ride-turn-then"><TurnIcon turn={then} size={30} label={`${t('ride.then')} ${t(`ride.turn.${then.kind}`, { n: then.exit })}`} /></Box>}
          </Box>
          {way && <Typography noWrap data-testid="ride-turn-way" sx={{ fontSize: 18, fontWeight: 700, lineHeight: 1.2 }}>{way}</Typography>}
        </Box>
      </Box>
      <Box role="group" aria-label={to} sx={{ textAlign: 'right' }}>
        <Box data-testid="ride-left" sx={{ ...HEAD, fontSize: 24, whiteSpace: 'nowrap' }}>{fmtKm(distance)}</Box>
        <Box data-testid="ride-time" sx={{ ...HEAD, mt: 0.5, fontSize: 20, color: 'text.secondary', whiteSpace: 'nowrap' }}>{time}</Box>
      </Box>
    </Box>
  );
}

/** One line under the numbers: a problem with the position first, then the climbing ahead. */
function statusText(ride: Ride, gain: number | null, finished: boolean, t: TFunction): { text: string; problem: boolean } {
  if (ride.signal !== 'ok') return { text: t(`ride.signal.${ride.signal}`), problem: ride.signal !== 'waiting' };
  if (!ride.onRoute) return { text: t(ride.d === null ? 'ride.notYet' : 'ride.off'), problem: true };
  if (finished) return { text: t('ride.finishedHint'), problem: false };
  if (gain === null) return { text: t('trip.noHeights'), problem: false };
  return { text: gain < 10 ? t('ride.flat') : t('ride.gain', { m: fmtInt(gain) }), problem: false };
}

/** The ride: how far and how much climbing is left, readable from the handlebars. */
export function RidePanel() {
  const { t } = useI18n();
  const trip = useTrip();
  const ride = useAppStore((s) => s.ride);
  const waypoints = useAppStore((s) => s.waypoints);
  const places = useAppStore((s) => s.places);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const phone = useMediaQuery('(max-width:899px)'); // wider screens have it in the side panel
  const box = useRef<HTMLDivElement>(null);
  useRideTracking(trip, attempt);
  useWakeLock();
  const { hasTurns, next } = useNavigation(trip);
  const { reroute, rerouting } = useReroute(trip);
  const shown = !!trip && !!ride;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // the credits of the map stay above the panel
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--bce-sheet-peek', `${Math.round(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, [shown]);
  if (!trip || !ride) return null;
  const left = remaining(trip, ride.d);
  const finished = left.finished;
  const status = statusText(ride, left.gain, left.finished, t);
  const dest = trip.route.kind === 'gpx' ? null : routeDestination(places, waypoints);
  const kind = dest && dest.name === null ? dest.kind : 'other';
  const canReroute = ride.signal === 'ok' && !ride.onRoute && trip.route.kind === 'calculated';
  const to = t(`ride.to.${kind}`);
  const compact = phone && !open && !finished;
  const toggle = phone && !finished && (
    <IconButton onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t('ride.details')} data-testid="ride-details" sx={{ width: 48, height: 48, color: 'text.primary', flexShrink: 0, ...(open ? { position: 'absolute', top: 4, right: 4 } : { mr: -1 }) }}>
      {open ? <ExpandMoreIcon /> : <ExpandLessIcon />}
    </IconButton>
  );
  const retry = ride.signal === 'denied' || ride.signal === 'unavailable';
  return (
    <Box ref={box} data-testid="ride-panel" sx={{ position: 'relative', ...(compact ? { px: 2, py: 1.25 } : { px: 2.5, pt: open && phone && !finished ? 6 : 2, pb: 2.5 }) }}>
      <RideSaver next={next} left={left.distance} problem={ride.signal !== 'ok' || !ride.onRoute} finished={finished} />
      {compact ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <CompactRow next={next} to={to} distance={left.distance} />
          {toggle}
        </Box>
      ) : toggle}
      {next && !finished && !compact && <NextTurn nav={next} />}
      {compact ? null : finished ? (
        <Typography component="h1" data-testid="ride-finished" sx={{ ...HEAD, fontSize: 64 }}>{t('ride.finished')}</Typography>
      ) : hasTurns ? (
        // the turn is the headline; what is left fits one line under it
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, ...(next ? { mt: 1.5, pt: 1.25, borderTop: '1.5px solid', borderColor: 'divider' } : {}) }}>
          <Typography component="h1" color="text.secondary" sx={{ flex: 1, minWidth: 0, fontSize: 18, fontWeight: 600, lineHeight: 1.2 }}>{to}</Typography>
          <Box data-testid="ride-left" sx={{ ...HEAD, fontSize: 34, whiteSpace: 'nowrap' }}>{fmtKm(left.distance)}</Box>
          <Box data-testid="ride-time" sx={{ ...HEAD, fontSize: 34, whiteSpace: 'nowrap' }}>~{fmtDuration(rideTime(left.distance))}</Box>
        </Box>
      ) : (
        <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 2 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="h1" color="text.secondary" sx={{ fontSize: 20, fontWeight: 600, lineHeight: 1.2 }}>{to}</Typography>
            <Box data-testid="ride-left" sx={{ ...HEAD, fontSize: 'clamp(64px, 24vw, 96px)', lineHeight: 0.92, whiteSpace: 'nowrap' }}>{fmtKm(left.distance)}</Box>
          </Box>
          <Box data-testid="ride-time" sx={{ ...HEAD, fontSize: 44, lineHeight: 1.1, whiteSpace: 'nowrap' }}>~{fmtDuration(rideTime(left.distance))}</Box>
        </Box>
      )}
      {!compact && <RideProfile trip={trip} d={ride.d} />}
      {(!compact || status.problem || ride.signal === 'waiting') && <Typography role="status" data-testid="ride-status" sx={{ mt: compact ? 1 : 1.25, fontSize: compact ? 17 : 20, lineHeight: 1.25, fontWeight: 700, ...(status.problem ? { pl: 1.25, borderLeft: '5px solid', borderColor: 'secondary.main' } : {}) }}>{status.text}</Typography>}
      {canReroute && (
        <Button variant="contained" fullWidth startIcon={<RouteIcon />} disabled={rerouting} onClick={reroute} data-testid="ride-reroute" sx={{ ...HEAD, mt: compact ? 1 : 1.5, minHeight: compact ? 52 : 60, fontSize: compact ? 22 : 26 }}>
          {t(rerouting ? 'ride.rerouting' : 'ride.reroute')}
        </Button>
      )}
      {retry && <Button variant="outlined" fullWidth onClick={() => setAttempt(attempt + 1)} data-testid="ride-retry" sx={{ mt: 1.5, minHeight: 56, fontSize: 18 }}>{t('ride.retry')}</Button>}
      {finished && <Button variant="contained" fullWidth onClick={endRide} data-testid="ride-done" sx={{ ...HEAD, mt: 1.5, minHeight: 60, fontSize: 28 }}>{t('ride.end')}</Button>}
    </Box>
  );
}
