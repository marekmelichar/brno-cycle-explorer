import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Box, Button, ButtonBase, CircularProgress, Collapse, Typography, useMediaQuery } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import DiaryIcon from '@mui/icons-material/HistoryEdu';
import EditIcon from '@mui/icons-material/Edit';
import RouteIcon from '@mui/icons-material/Route';
import { elevationStats, haversine, lineLength } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { SearchBox } from '../../components/SearchBox';
import { currentPosition, useRoutePlanner } from '../../hooks/routePlanner';
import { useRides } from '../../hooks/useRides';
import { useI18n } from '../../i18n';
import { fmtDuration, fmtKm } from '../../services/format';
import { ARRIVED_M, MAX_PLACES, estimateRide, profilePath, rideTime, routeDestination, type MyPlace, type PlaceKind } from '../../services/places';
import { openSavedRoute } from '../../services/savedRoutes';
import { useAppStore } from '../../store/useAppStore';
import { FONT, FONT_HEAD } from '../../theme';
import { PlaceDialog } from './PlaceDialog';
import { PlaceIcon } from './PlaceIcon';
import { RideToday } from './RideToday';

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
        minHeight: 56,
        px: 2,
        gap: 1.5,
        textAlign: 'left',
        bgcolor: on ? 'secondary.main' : 'transparent',
        color: on ? 'secondary.contrastText' : 'text.primary',
        '&:hover': { bgcolor: on ? 'secondary.main' : 'action.hover' },
        '&.Mui-focusVisible': { outline: '3px solid', outlineColor: on ? 'text.primary' : 'secondary.main', outlineOffset: -3 },
      }}
    >
      <PlaceIcon kind={kind} />
      <Box component="span" sx={{ ...HEAD, flex: 1, minWidth: 0, fontSize: 24, lineHeight: 1.1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</Box>
      {detail && <Box component="span" sx={{ fontSize: 16, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{detail}</Box>}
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
  const openPlanner = useAppStore((s) => s.openPlanner);
  const clearPlanner = useAppStore((s) => s.clearPlanner);
  const { goTo, calculating, locatingTo } = useRoutePlanner();
  const origin = useOrigin();
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<MyPlace | null>(null);
  const [unfolded, setUnfolded] = useState<boolean | null>(null);

  const label = (p: MyPlace) => p.name ?? t(`home.kind.${p.kind}`);
  const planned = waypoints.length >= 2 && (calculating || active?.kind === 'calculated');
  const target = planned ? routeDestination(places, waypoints) : null;
  // a destination from the search box gets a row of its own
  const other = planned && !target ? waypoints[waypoints.length - 1] : null;
  const spinner = <CircularProgress size={18} color="inherit" />;
  const newPlace = (position: LngLat | null = null, name: string | null = null): MyPlace => ({ id: `p-${Date.now().toString(36)}`, kind: 'other', name, position });
  // places without a position share one row until they are set
  const unset = editing ? [] : places.filter((p) => !p.position);
  const favorites = places.filter((p) => p.kind === 'other');
  // with something inside it is open until folded by hand
  const favoritesOpen = editing || (unfolded ?? favorites.length > 0);
  const real = !calculating && candidate ? { detail: fmtKm(candidate.distance), time: `~${fmtDuration(rideTime(candidate.distance))}` } : { time: calculating ? spinner : undefined };

  const row = (p: MyPlace) => {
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
    return <Row key={p.id} testid={testid} kind={p.kind} name={label(p)} on={on} {...info} onClick={() => (on ? openPlanner(false) : goTo({ name: label(p), position }))} />;
  };

  return (
    <Box component="section" aria-label={t('home.places')} data-testid="my-places">
      <Box sx={{ display: 'flex', alignItems: 'center', px: 2, minHeight: 48 }}>
        <Typography variant="overline" color="text.secondary" component="h2" sx={{ flex: 1 }}>{t('home.places')}</Typography>
        <Button sx={{ minHeight: 48 }} startIcon={editing ? undefined : <EditIcon sx={{ fontSize: 16 }} />} onClick={() => setEditing(!editing)} data-testid="places-edit">
          {editing ? t('home.done') : t('home.edit')}
        </Button>
      </Box>
      {places.filter((p) => p.kind !== 'other' && !unset.includes(p)).map(row)}
      {unset.length > 0 && (
        <Box role="group" aria-label={t('home.set')} sx={{ display: 'flex', flexWrap: 'wrap', px: 1, pb: 1 }}>
          {unset.map((p) => (
            <ButtonBase
              key={p.id}
              onClick={() => setDialog(p)}
              title={t('home.set')}
              data-testid={`place-${p.id}`}
              sx={{ fontFamily: FONT, minWidth: 0, minHeight: 48, px: 1, mr: 1, gap: 1.5, fontSize: 16, color: 'text.secondary', '&:hover': { bgcolor: 'action.hover' }, ...FOCUS }}
            >
              <AddIcon sx={{ fontSize: 24 }} />
              <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label(p)}</Box>
            </ButtonBase>
          ))}
        </Box>
      )}
      <ButtonBase
        onClick={() => setUnfolded(!favoritesOpen)}
        disabled={editing}
        aria-expanded={favoritesOpen}
        aria-controls="favorites"
        data-testid="favorites-toggle"
        sx={{ fontFamily: FONT, display: 'flex', width: '100%', minHeight: 56, px: 2, gap: 1.5, textAlign: 'left', '&:hover': { bgcolor: 'action.hover' }, ...FOCUS }}
      >
        <PlaceIcon kind="other" />
        <Box component="span" sx={{ ...HEAD, flex: 1, fontSize: 24, lineHeight: 1.1 }}>{t('home.favorites')}</Box>
        {favorites.length > 0 && <Box component="span" sx={{ fontSize: 16 }}>{favorites.length}</Box>}
        {!editing && (favoritesOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />)}
      </ButtonBase>
      <Collapse in={favoritesOpen} id="favorites" unmountOnExit>
        <Box sx={{ pl: 2 }}>
          {favorites.map(row)}
          {places.length < MAX_PLACES && (
            <Button startIcon={<AddIcon />} onClick={() => setDialog(newPlace())} data-testid="place-add" sx={{ mx: 1, my: 0.5, minHeight: 48 }}>{t('home.addPlace')}</Button>
          )}
        </Box>
      </Collapse>
      {other && !editing && <Row testid="place-destination" kind="other" name={other.name} on {...real} onClick={() => openPlanner(false)} />}
      {planned && !editing && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, px: 1, py: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
          {other && places.length < MAX_PLACES && <Button sx={{ minHeight: 48 }} onClick={() => setDialog(newPlace(other.position, other.name.slice(0, 30)))}>{t('home.savePlace')}</Button>}
          <Button sx={{ minHeight: 48 }} onClick={clearPlanner} data-testid="route-clear">{t('home.clearRoute')}</Button>
        </Box>
      )}
      {dialog && <PlaceDialog key={dialog.id} place={dialog} onClose={() => setDialog(null)} />}
    </Box>
  );
}

/** The route saved last. */
function SavedTrip() {
  const { t } = useI18n();
  const route = useAppStore((s) => s.savedRoutes[0]);
  const openTrip = useAppStore((s) => s.openTrip);
  const info = useMemo(() => {
    if (!route) return null;
    const gain = route.elevations ? elevationStats(route.elevations)?.gain ?? null : null;
    return { distance: route.distance ?? route.lines.reduce((a, l) => a + lineLength(l), 0), gain, path: profilePath(route.elevations, 300, 44) };
  }, [route]);
  if (!route || !info) return null;
  const open = () => {
    openTrip(); // first, so the map is already its new size when it fits the route
    openSavedRoute(route);
  };
  return (
    <ButtonBase
      onClick={open}
      data-testid="saved-trip"
      sx={{ display: 'block', width: '100%', textAlign: 'left', fontFamily: FONT, px: 2, py: 1.5, borderTop: '1px solid', borderColor: 'divider', color: 'text.primary', ...FOCUS }}
    >
      <Box component="span" sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 16 }}>
        {t('home.savedTrip')}
        <ArrowForwardIcon fontSize="small" />
      </Box>
      <Box component="span" sx={{ ...HEAD, display: 'block', fontWeight: 800, fontSize: 28, mt: 0.5 }}>{route.name}</Box>
      {info.path && (
        <svg aria-hidden="true" width="100%" height={48} viewBox="0 -2 300 48" preserveAspectRatio="none" style={{ display: 'block', margin: '8px 0 6px' }}>
          <path d={`${info.path}L300 46L0 46Z`} fill="var(--bce-tint)" />
          <path d={info.path} fill="none" stroke="var(--bce-red)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <Box component="span" sx={{ ...HEAD, display: 'flex', gap: 2, fontSize: 21, mt: 0.75 }}>
        <span>{fmtKm(info.distance)}</span>
        {info.gain !== null && <span>{t('home.climb', { m: Math.round(info.gain) })}</span>}
        <span>~{fmtDuration(rideTime(info.distance))}</span>
      </Box>
    </ButtonBase>
  );
}

/** A few more saved routes; all of them are in the planner. */
const OTHER_SAVED = 2;
function OtherSaved() {
  const { t } = useI18n();
  const saved = useAppStore((s) => s.savedRoutes);
  const openTrip = useAppStore((s) => s.openTrip);
  const openPlanner = useAppStore((s) => s.openPlanner);
  if (saved.length < 2) return null;
  const more = saved.length - 1 - OTHER_SAVED;
  return (
    <Box data-testid="saved-others">
      {saved.slice(1, 1 + OTHER_SAVED).map((r) => {
        const distance = r.distance ?? r.lines.reduce((a, l) => a + lineLength(l), 0);
        return (
          <ButtonBase
            key={r.id}
            onClick={() => {
              openTrip();
              openSavedRoute(r);
            }}
            data-testid="saved-other"
            sx={{ fontFamily: FONT, display: 'flex', width: '100%', minHeight: 56, px: 2, gap: 1.5, textAlign: 'left', '&:hover': { bgcolor: 'action.hover' }, ...FOCUS }}
          >
            <Box component="span" sx={{ flex: 1, minWidth: 0, fontSize: 18, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</Box>
            <Box component="span" sx={{ fontSize: 16, whiteSpace: 'nowrap' }}>{fmtKm(distance)}</Box>
            <Box component="span" sx={{ ...HEAD, fontSize: 21, whiteSpace: 'nowrap' }}>~{fmtDuration(rideTime(distance))}</Box>
          </ButtonBase>
        );
      })}
      {more > 0 && <Button fullWidth onClick={() => openPlanner(true)} data-testid="saved-all" sx={{ minHeight: 48 }}>{t('home.allSaved', { n: saved.length })}</Button>}
    </Box>
  );
}

/** The way to the diary, with what is in it. */
function MyRides() {
  const { t } = useI18n();
  const set = useAppStore((s) => s.set);
  const { data: rides } = useRides();
  return (
    <ButtonBase
      onClick={() => set({ tab: 'rides', tripOpen: false, rideOpen: null })}
      data-testid="my-rides"
      sx={{ ...HEAD, fontSize: 24, display: 'flex', width: '100%', minHeight: 64, px: 2, gap: 1.5, textAlign: 'left', borderTop: '1px solid', borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' }, ...FOCUS }}
    >
      <DiaryIcon />
      <Box component="span" sx={{ flex: 1 }}>{t('rides.title')}</Box>
      {!!rides?.length && <Box component="span" sx={{ fontFamily: FONT, fontSize: 16, fontWeight: 600 }}>{fmtKm(rides.reduce((a, r) => a + r.distance, 0))}</Box>}
      <ArrowForwardIcon />
    </ButtonBase>
  );
}

/** First screen: where to. My places, whether to ride today, saved routes and an empty plan. */
export function HomePanel() {
  const { t, lang } = useI18n();
  const desktop = useMediaQuery('(min-width:900px)');
  const { goTo } = useRoutePlanner();
  const openPlanner = useAppStore((s) => s.openPlanner);
  const today = new Date().toLocaleDateString(lang === 'cs' ? 'cs-CZ' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <Box data-testid="home-panel">
      {desktop && (
        <Box sx={{ px: 2, pt: 2, pb: 2 }}>
          <Typography component="h1" sx={{ ...HEAD, fontWeight: 800, fontSize: 60, lineHeight: 0.86 }}>Brno</Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>{today}</Typography>
        </Box>
      )}
      <Box sx={{ px: 2, pb: 0.5 }}>
        <SearchBox size="medium" placeholder={t('home.whereTo')} onSelect={(r) => goTo({ name: r.label.split(',').slice(0, 2).join(','), position: [r.lon, r.lat] })} />
      </Box>
      <Places />
      <RideToday />
      <SavedTrip />
      <OtherSaved />
      <ButtonBase
        onClick={() => openPlanner(useAppStore.getState().waypoints.length > 0)}
        data-testid="plan-trip"
        sx={{ ...HEAD, fontSize: 24, display: 'flex', width: '100%', minHeight: 64, px: 2, gap: 1.5, justifyContent: 'flex-start', textAlign: 'left', borderTop: '1px solid', borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' }, ...FOCUS }}
      >
        <RouteIcon />
        <Box component="span" sx={{ flex: 1 }}>{t('home.planTrip')}</Box>
        <ArrowForwardIcon />
      </ButtonBase>
      <MyRides />
    </Box>
  );
}
