import { NewSpot, usePersonalSpots } from './PersonalSpots';
import { meetsLimit } from './urbanChoice';
import { PickSpot, UrbanHour } from './UrbanHour';
import maplibregl from 'maplibre-gl';
import { getMapHandle } from '../../services/mapHandle';
import { linesBounds } from '../../services/geometry';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, Link, MenuItem, TextField, Typography } from '@mui/material';
import { Fold } from '../../components/Fold';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { filterSpots, surfaces, type Surface, type UrbanSpot } from './urbanSpots';

export function UrbanFreeride() {
  const { t } = useI18n();
  const [open, setOpen] = useState(() => useAppStore.getState().urbanSelection.length > 0);
  const [filter, setFilter] = useState<Surface | 'all'>('all');
  const { data, save, unavailable } = usePersonalSpots();
  const [limit, setLimit] = useState(0);
  const spots = useMemo(() => [...data.custom.filter(s => filter === 'all' || s.surface === filter), ...filterSpots(filter)]
    .filter(s => meetsLimit(s, limit)), [data.custom, filter, limit]);
  function mark(key: 'favourites' | 'visited', name: string) {
    const list = data[key];
    save({ ...data, [key]: list.includes(name) ? list.filter(n => n !== name) : [name, ...list] });
  }

  const selected = useAppStore(s => s.urbanSelection);
  const detail = useAppStore(s => s.cycleDetail?.poi?.urban);
  useEffect(() => {
    const map = getMapHandle();
    if (!map || !open) return;
    const pins = spots.flatMap((spot, index) => {
      if (detail === spot) return [];
      const el = document.createElement('button');
      el.type = 'button';
      el.className = selected.includes(spot.name) ? 'bce-place bce-place-on' : 'bce-place';
      el.dataset.testid = 'urban-pin';
      el.title = spot.name;
      el.setAttribute('aria-label', spot.name);
      el.textContent = spot.approximate ? '?' : String(index + 1);
      el.addEventListener('click', event => {
        event.stopPropagation();
        show(spot);
      });
      return [new maplibregl.Marker({ element: el }).setLngLat(spot.position).addTo(map)];
    });
    return () => pins.forEach(pin => pin.remove());
  }, [open, spots, selected, detail]);

  function overview() {
    const bounds = linesBounds([spots.map(s => s.position)]);
    const st = useAppStore.getState();
    st.set({ sheet: 'half', cycleDetail: null, selectedFeatureId: null });
    if (bounds) st.fitTo(bounds);
  }

  function show(spot: UrbanSpot) {
    const { fitTo, set } = useAppStore.getState();
    const [lon, lat] = spot.position;
    set({
      selectedFeatureId: null,
      sheet: 'peek',
      cycleDetail: {
        routes: [], trail: null, way: null,
        poi: { name: spot.name, type: spot.type, position: spot.position, urban: spot },
      },
    });
    fitTo([lon, lat, lon, lat]);
  }

  return (
    <Fold testid="urban-toggle" id="urban-freeride" title="Urban Freeride" open={open} onToggle={() => setOpen(!open)}>
      <Box sx={{ px: 2, pb: 1.5 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
          {(['all', ...surfaces] as const).map((key) => (
            <Chip key={key} label={t(`urban.${key}`)} aria-pressed={key === filter}
              color={key === filter ? 'primary' : 'default'} onClick={() => setFilter(key)} />
          ))}
        </Box>
        <Typography variant="caption" component="p" sx={{ my: 1 }}>{t('urban.guide')}</Typography>
        <TextField select size="small" fullWidth label={t('urban.limit')} value={limit} sx={{ mt: 1 }}
          onChange={e => setLimit(Number(e.target.value))}>
          <MenuItem value={0}>{t('urban.unlimited')}</MenuItem>
          {[1,2,3,4,5].map(d => <MenuItem key={d} value={d}>{d}/5</MenuItem>)}
        </TextField>
        <Button data-testid="urban-overview" disabled={!spots.length} onClick={overview}>{t('urban.overview')}</Button>
        <NewSpot custom={data.custom} add={spot => {
          save({ ...data, custom: [spot, ...data.custom] });
          setFilter('all'); setLimit(0);
        }} />
        {unavailable && <Alert severity="warning">{t('urban.storage')}</Alert>}
        <UrbanHour pool={spots} limit={limit} personal={data} remember={recent => save({ ...data, recent })} />
        {!spots.length && <Typography>{t('urban.empty')}</Typography>}
        {spots.map((spot, index) => (
          <Box key={spot.name} sx={{ py: 1, borderTop: '1px solid', borderColor: 'divider' }}>
            <Typography variant="subtitle2">{spot.approximate ? '?' : index + 1} · {spot.name}</Typography>
            <Typography variant="body2">
              {t(`cycle.poi.${spot.type}`)} · {t(`urban.${spot.surface}`)} · {spot.difficulty ? spot.difficulty + '/5' : t(spot.approximate ? 'urban.area' : 'urban.unknown')}
            </Typography>
            {spot.photo && <img src={spot.photo} width="100%" alt={spot.name} />}
            <Box>
              {(['favourites', 'visited'] as const).map(key => (
                <Chip size="small" key={key} sx={{ mr: 1, mt: 0.5 }} label={t(`urban.${key}`)}
                  aria-pressed={data[key].includes(spot.name)} color={data[key].includes(spot.name) ? 'primary' : 'default'}
                  onClick={() => mark(key, spot.name)} />
              ))}
            </Box>
            <PickSpot spot={spot} />
            <Button onClick={() => show(spot)} sx={{ mr: 1 }}>{t('urban.show')}</Button>
            {spot.source && <Link href={spot.source} target="_blank" rel="noreferrer" variant="body2">
              {t(spot.approximate ? 'urban.source' : 'urban.photo')}
            </Link>}
          </Box>
        ))}
      </Box>
    </Fold>
  );
}
