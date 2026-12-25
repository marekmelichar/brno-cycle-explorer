import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Box, Button, ButtonBase, CircularProgress, Collapse, Typography, useMediaQuery } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import EditIcon from '@mui/icons-material/Edit';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { elevationStats, haversine, lineLength } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { SearchBox } from '../../components/SearchBox';
import { useAppConfig, useInfrastructure } from '../../hooks/data';
import { currentPosition, useRoutePlanner } from '../../hooks/routePlanner';
import { useI18n } from '../../i18n';
import { fmtDuration, fmtKm } from '../../services/format';
import { BRNO_CENTER } from '../../services/geometry';
import { ARRIVED_M, MAX_PLACES, estimateRide, profilePath, rideTime, routeDestination, type MyPlace, type PlaceKind } from '../../services/places';
import { openSavedRoute } from '../../services/savedRoutes';
import { useAppStore } from '../../store/useAppStore';
import { FONT, FONT_HEAD } from '../../theme';
import { InfrastructurePanel } from '../infrastructure/InfrastructurePanel';
import { WeatherChip } from '../map/WeatherChip';
import { InfraLegend, MapModes } from './MapModes';
import { PlaceDialog } from './PlaceDialog';
import { PlaceIcon } from './PlaceIcon';

const HEAD = { fontFamily: FONT_HEAD, fontWeight: 700, lineHeight: 1 } as const;
const FOCUS = { '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 } } as const;

/**
 * Where the distances in the list are measured from: the device when the user has already allowed
 * location (opening the app never triggers the browser's question), otherwise home.
 */
function useOrigin(): LngLat | null {
  const home = useAppStore((s) => s.places.find((p) => p.kind === 'home' && p.position)?.position ?? null);
  const [device, setDevice] = useState<LngLat | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const p = await navigator.permissions.query({ name: 'geolocation' });
        if (p.state !== 'granted') return;
        const here = await currentPosition();
        if (alive && here) setDevice(here);
      } catch {
        /* permissions API missing: measure from home */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return device ?? home;
}

function Row({ kind, name, detail, time, on, testid, onClick }: { kind: PlaceKind; name: string; detail?: ReactNode; time?: ReactNode; on?: boolean; testid: string; onClick: () => void }) {
  return (
    <ButtonBase
      onClick={onClick}
      aria-pressed={on}
      data-testid={testid}
      sx={{
        fontFamily: FONT,
        display: 'flex',
        width: '100%',
        minHeight: 52,
        px: 2,
        gap: 1.5,
        textAlign: 'left',
        borderTop: '1px solid',
        borderColor: 'divider',
        bgcolor: on ? 'secondary.main' : 'transparent',
        color: on ? 'secondary.contrastText' : 'text.primary',
        '&:hover': { bgcolor: on ? 'secondary.main' : 'action.hover' },
        '&.Mui-focusVisible': { outline: '3px solid', outlineColor: on ? 'text.primary' : 'secondary.main', outlineOffset: -3 },
      }}
    >
      <PlaceIcon kind={kind} />
      <Box component="span" sx={{ ...HEAD, flex: 1, minWidth: 0, fontSize: 24, lineHeight: 1.1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</Box>
      {detail && <Box component="span" sx={{ fontSize: 15, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{detail}</Box>}
      {time && <Box component="span" sx={{ ...HEAD, fontWeight: 800, fontSize: 24, minWidth: 62, textAlign: 'right', whiteSpace: 'nowrap' }}>{time}</Box>}
    </ButtonBase>
  );
}

function Places() {
  const { t } = useI18n();
  const places = useAppStore((s) => s.places);
  const waypoints = useAppStore((s) => s.waypoints);
  const active = useAppStore((s) => s.activeRoute);
  const candidate = useAppStore((s) => s.candidates.find((c) => c.id === s.selectedCandidateId));
  const openTrip = useAppStore((s) => s.openTrip);
  const clearPlanner = useAppStore((s) => s.clearPlanner);
  const { goTo, calculating, locatingTo } = useRoutePlanner();
  const origin = useOrigin();
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<MyPlace | null>(null);

  const label = (p: MyPlace) => p.name ?? t(`home.kind.${p.kind}`);
  const planned = waypoints.length >= 2 && (calculating || active?.kind === 'calculated');
  const target = planned ? routeDestination(places, waypoints) : null;
  // a destination from the search box gets a row of its own
  const other = planned && !target ? waypoints[waypoints.length - 1] : null;
  const spinner = <CircularProgress size={18} color="inherit" />;
  const newPlace = (position: LngLat | null = null, name: string | null = null): MyPlace => ({ id: `p-${Date.now().toString(36)}`, kind: 'other', name, position });
  const real = !calculating && candidate ? { detail: fmtKm(candidate.distance), time: `~${fmtDuration(rideTime(candidate.distance))}` } : { time: calculating ? spinner : undefined };

  return (
    <Box component="section" aria-label={t('home.places')} data-testid="my-places">
      <Box sx={{ display: 'flex', alignItems: 'center', px: 2, minHeight: 40 }}>
        <Typography variant="overline" color="text.secondary" component="h2" sx={{ flex: 1 }}>{t('home.places')}</Typography>
        <Button size="small" startIcon={editing ? undefined : <EditIcon sx={{ fontSize: 16 }} />} onClick={() => setEditing(!editing)} data-testid="places-edit">
          {editing ? t('home.done') : t('home.edit')}
        </Button>
      </Box>
      {places.map((p) => {
        const testid = `place-${p.id}`;
        if (editing || !p.position) {
          return <Row key={p.id} testid={testid} kind={p.kind} name={label(p)} detail={editing && p.position ? t('home.change') : t('home.set')} onClick={() => setDialog(p)} />;
        }
        const position = p.position;
        const on = target?.id === p.id;
        const locating = locatingTo === position;
        const here = origin && haversine(origin, position) < ARRIVED_M;
        const est = origin && !here ? estimateRide(origin, position) : null;
        const info = on ? real : locating ? { time: spinner } : est ? { detail: `~${fmtKm(est.distance)}`, time: `~${fmtDuration(est.duration)}` } : {};
        return <Row key={p.id} testid={testid} kind={p.kind} name={label(p)} on={on} {...info} onClick={() => (on ? clearPlanner() : goTo({ name: label(p), position }))} />;
      })}
      {other && !editing && <Row testid="place-destination" kind="other" name={other.name} on {...real} onClick={clearPlanner} />}
      {editing && places.length < MAX_PLACES && (
        <Button startIcon={<AddIcon />} onClick={() => setDialog(newPlace())} data-testid="place-add" sx={{ mx: 1, my: 0.5 }}>{t('home.addPlace')}</Button>
      )}
      {planned && !editing && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, px: 1, py: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
          <Button size="small" endIcon={<ArrowForwardIcon />} disabled={calculating || !active} onClick={openTrip} data-testid="route-detail">{t('home.routeDetail')}</Button>
          {other && places.length < MAX_PLACES && <Button size="small" onClick={() => setDialog(newPlace(other.position, other.name.slice(0, 30)))}>{t('home.savePlace')}</Button>}
          <Button size="small" onClick={clearPlanner} data-testid="route-clear">{t('home.clearRoute')}</Button>
        </Box>
      )}
      {dialog && <PlaceDialog key={dialog.id} place={dialog} onClose={() => setDialog(null)} />}
    </Box>
  );
}

/** The route saved last, or an invitation to plan one. */
function SavedTrip() {
  const { t } = useI18n();
  const route = useAppStore((s) => s.savedRoutes[0]);
  const setTab = useAppStore((s) => s.setTab);
  const openTrip = useAppStore((s) => s.openTrip);
  const info = useMemo(() => {
    if (!route) return null;
    const gain = route.elevations ? elevationStats(route.elevations)?.gain ?? null : null;
    return { distance: route.distance ?? route.lines.reduce((a, l) => a + lineLength(l), 0), gain, path: profilePath(route.elevations, 300, 44) };
  }, [route]);
  const open = () => {
    if (!route) return setTab('planner');
    openTrip(); // first, so the map is already its new size when it fits the route
    openSavedRoute(route);
  };
  return (
    <ButtonBase
      onClick={open}
      data-testid="saved-trip"
      sx={{ display: 'block', width: '100%', textAlign: 'left', fontFamily: FONT, px: 2, py: 1.5, borderTop: '2px solid', borderBottom: '1px solid', borderTopColor: 'text.primary', borderBottomColor: 'divider', bgcolor: 'var(--bce-tint)', color: 'text.primary', ...FOCUS }}
    >
      <Box component="span" sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 15 }}>
        {route ? t('home.savedTrip') : t('home.noTrip')}
        <ArrowForwardIcon fontSize="small" />
      </Box>
      <Box component="span" sx={{ ...HEAD, display: 'block', fontWeight: 800, fontSize: 28, mt: 0.5 }}>{route ? route.name : t('home.planTrip')}</Box>
      {info?.path && (
        <svg aria-hidden="true" width="100%" height={48} viewBox="0 -2 300 48" preserveAspectRatio="none" style={{ display: 'block', margin: '8px 0 6px' }}>
          <path d={`${info.path}L300 46L0 46Z`} fill="var(--bce-paper)" />
          <path d={info.path} fill="none" stroke="var(--bce-red)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {info && (
        <Box component="span" sx={{ ...HEAD, display: 'flex', gap: 2, fontSize: 21, mt: 0.75 }}>
          <span>{fmtKm(info.distance)}</span>
          {info.gain !== null && <span>{t('home.climb', { m: Math.round(info.gain) })}</span>}
          <span>~{fmtDuration(rideTime(info.distance))}</span>
        </Box>
      )}
    </ButtonBase>
  );
}

/** City layers one by one and the state of the data; opens by itself when the data has a problem. */
function Layers() {
  const { t } = useI18n();
  const { data, error } = useInfrastructure();
  const [choice, setChoice] = useState<boolean | null>(null);
  const problem = !!error || (!!data && !data.meta.refreshing && (data.meta.featureCount === 0 || !!data.meta.lastError));
  const open = choice ?? problem;
  return (
    <Box>
      <ButtonBase onClick={() => setChoice(!open)} aria-expanded={open} aria-controls="home-layers" data-testid="layers-toggle" sx={{ display: 'flex', width: '100%', minHeight: 48, px: 2, justifyContent: 'space-between', ...FOCUS }}>
        <Typography variant="subtitle2" component="span">{t('home.layers')}</Typography>
        {open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
      </ButtonBase>
      <Collapse in={open} id="home-layers">
        <InfrastructurePanel />
      </Collapse>
    </Box>
  );
}

/** First screen: today, where to, my places, the saved trip; single layers are folded at the end. */
export function HomePanel() {
  const { t, lang } = useI18n();
  const desktop = useMediaQuery('(min-width:900px)');
  const { data: config } = useAppConfig();
  const { goTo } = useRoutePlanner();
  const today = new Date().toLocaleDateString(lang === 'cs' ? 'cs-CZ' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <Box data-testid="home-panel">
      {desktop ? (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 1, px: 2, pt: 2, pb: 1.5 }}>
          <Box>
            <Typography component="h1" sx={{ ...HEAD, fontWeight: 800, fontSize: 60, lineHeight: 0.86 }}>Brno</Typography>
            <Typography color="text.secondary" sx={{ mt: 1, fontSize: 15 }}>{today}</Typography>
          </Box>
          {config?.weather.available && <WeatherChip center={BRNO_CENTER} inline />}
        </Box>
      ) : (
        config?.cycle.available && (
          <Box sx={{ borderTop: '1.5px solid', borderBottom: '1.5px solid', borderColor: 'text.primary', mb: 1.5 }}>
            <MapModes />
          </Box>
        )
      )}
      <Box sx={{ px: 2, pb: 0.5 }}>
        <SearchBox placeholder={t('home.whereTo')} onSelect={(r) => goTo({ name: r.label.split(',').slice(0, 2).join(','), position: [r.lon, r.lat] })} />
      </Box>
      <Places />
      <SavedTrip />
      {!desktop && (
        <Box sx={{ px: 2, pt: 1.5 }}>
          <InfraLegend />
        </Box>
      )}
      <Layers />
    </Box>
  );
}
