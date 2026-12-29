import { useEffect, useMemo, useState } from 'react';
import { Box, Button, Checkbox, Chip, Collapse, FormControlLabel, Typography } from '@mui/material';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import maplibregl from 'maplibre-gl';
import { useI18n } from '../../i18n';
import { fmtKm } from '../../services/format';
import { getMapHandle } from '../../services/mapHandle';
import { viaOptions } from '../../services/viaSpots';
import { canAddSpot, useAppStore, type Waypoint } from '../../store/useAppStore';
import { usePersonalSpots } from '../map/PersonalSpots';
import { urbanSpots, type UrbanSpot } from '../map/urbanSpots';

const TYPES = ['pumptrack', 'dirt', 'skatepark', 'bike_area'] as const;
/** Rows shown before "show all". */
const SHOWN = 5;

const waypointOf = (spot: UrbanSpot, waypoints: Waypoint[]) =>
  waypoints.find((w) => w.position[0] === spot.position[0] && w.position[1] === spot.position[1]);

function toggle(spot: UrbanSpot) {
  const s = useAppStore.getState();
  const chosen = waypointOf(spot, s.waypoints);
  if (chosen) s.removeWaypoint(chosen.id);
  else s.addSpot(spot.position, spot.name);
}

/** Pump tracks and other spots the route should pass: a list by distance and pins on the map. */
export function ViaSpots() {
  const { t } = useI18n();
  const waypoints = useAppStore((s) => s.waypoints);
  const roundTrip = useAppStore((s) => s.roundTrip);
  const possible = useAppStore(canAddSpot);
  const { data } = usePersonalSpots();
  const [open, setOpen] = useState(() => waypoints.some((w) => w.spot));
  const [type, setType] = useState<(typeof TYPES)[number] | 'all'>('all');
  const [all, setAll] = useState(false);
  const spots = useMemo(() => [...data.custom, ...urbanSpots], [data.custom]);
  const { detour, list } = useMemo(
    () => viaOptions(spots.filter((s) => type === 'all' || s.type === type), waypoints, roundTrip),
    [spots, type, waypoints, roundTrip],
  );
  // the only spots of this type are the user's own
  const typeLabel = (k: UrbanSpot['type']) => t(k === 'bike_area' ? 'urban.local' : `cycle.poi.${k}`);
  const types = TYPES.filter((k) => spots.some((s) => s.type === k));
  const chosen = waypoints.filter((w) => w.spot).length;

  useEffect(() => {
    const map = getMapHandle();
    if (!map || !open) return;
    // a chosen spot has its marker of the plan
    const pins = list.filter(({ spot }) => !waypointOf(spot, waypoints)).map(({ spot }) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'bce-place';
      el.dataset.testid = 'via-pin';
      el.title = spot.name;
      el.setAttribute('aria-label', t('via.pin', { name: spot.name }));
      el.textContent = '+';
      el.addEventListener('click', (e) => {
        e.stopPropagation(); // not a tap that adds a point under the pin
        toggle(spot);
      });
      return new maplibregl.Marker({ element: el }).setLngLat(spot.position).addTo(map);
    });
    return () => pins.forEach((p) => p.remove());
  }, [open, list, waypoints, t]);

  return (
    <Box data-testid="via-spots">
      <Button
        fullWidth
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="via-spots"
        endIcon={open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
        data-testid="via-toggle"
        sx={{ minHeight: 48, px: 0, justifyContent: 'space-between', textAlign: 'left' }}
      >
        {chosen ? t('via.titleChosen', { n: chosen }) : t('via.title')}
      </Button>
      <Collapse in={open} id="via-spots" unmountOnExit>
        {!waypoints.length ? (
          <Typography variant="body2" color="text.secondary">{t('via.needStart')}</Typography>
        ) : (
          <>
            <Box role="group" aria-label={t('via.types')} sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, py: 0.5 }}>
              {(['all', ...types] as const).map((k) => (
                <Chip key={k} label={k === 'all' ? t('urban.all') : typeLabel(k)} aria-pressed={type === k} color={type === k ? 'primary' : 'default'} onClick={() => setType(k)} data-testid={`via-type-${k}`} />
              ))}
            </Box>
            {(all ? list : list.filter((o, i) => i < SHOWN || waypointOf(o.spot, waypoints))).map(({ spot, distance }) => {
              const on = !!waypointOf(spot, waypoints);
              return (
                <FormControlLabel
                  key={spot.name}
                  data-testid="via-spot"
                  sx={{ display: 'flex', minHeight: 52, mr: 0 }}
                  control={<Checkbox checked={on} disabled={!on && !possible} onChange={() => toggle(spot)} />}
                  label={
                    <>
                      {spot.name}
                      <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
                        {[typeLabel(spot.type), t(`urban.${spot.surface}`), t(!detour ? 'via.fromStart' : distance < 200 ? 'via.onWay' : 'via.detour', { km: fmtKm(distance) })].join(' · ')}
                      </Typography>
                    </>
                  }
                />
              );
            })}
            {!all && list.length > SHOWN && <Button onClick={() => setAll(true)} data-testid="via-all" sx={{ minHeight: 44, px: 0 }}>{t('via.showAll', { n: list.length })}</Button>}
            <Typography variant="body2" color="text.secondary">{t('via.hint')}</Typography>
          </>
        )}
      </Collapse>
    </Box>
  );
}
