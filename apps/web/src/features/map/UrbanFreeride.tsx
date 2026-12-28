import { useState } from 'react';
import { Box, Button, Chip, Link, Typography } from '@mui/material';
import { Fold } from '../../components/Fold';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { filterSpots, surfaces, type Surface, type UrbanSpot } from './urbanSpots';

export function UrbanFreeride() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Surface | 'all'>('all');
  const spots = filterSpots(filter);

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
        {spots.map((spot) => (
          <Box key={spot.name} sx={{ py: 1, borderTop: '1px solid', borderColor: 'divider' }}>
            <Typography variant="subtitle2">{spot.name}</Typography>
            <Typography variant="body2">
              {t(`cycle.poi.${spot.type}`)} · {t(`urban.${spot.surface}`)} · {spot.difficulty ? spot.difficulty + '/5' : t(spot.approximate ? 'urban.area' : 'urban.unknown')}
            </Typography>
            <Button onClick={() => show(spot)} sx={{ mr: 1 }}>{t('urban.show')}</Button>
            <Link href={spot.source} target="_blank" rel="noreferrer" variant="body2">
              {t(spot.approximate ? 'urban.source' : 'urban.photo')}
            </Link>
          </Box>
        ))}
      </Box>
    </Fold>
  );
}
