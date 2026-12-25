import { Box, Chip, FormControlLabel, SvgIcon, Switch, Typography } from '@mui/material';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { CYCLE_POI_TYPES, POI_ICONS, activePoiTypes } from './cycleLayers';

/** The three switches of the OSM cycling overlay and the filter of stops ("Map layers" panel). */
export function CycleSwitches({ ready }: { ready: boolean }) {
  const { t } = useI18n();
  const routes = useAppStore((s) => s.showCycleRoutes);
  const surface = useAppStore((s) => s.showCycleSurface);
  const poi = useAppStore((s) => s.showCyclePoi);
  const types = useAppStore((s) => s.cyclePoiTypes);
  const set = useAppStore((s) => s.set);
  const active = activePoiTypes(types);
  const rows = [
    { id: 'routes', on: routes, change: (v: boolean) => set({ showCycleRoutes: v }) },
    { id: 'surface', on: surface, change: (v: boolean) => set({ showCycleSurface: v }) },
    { id: 'poi', on: poi, change: (v: boolean) => set({ showCyclePoi: v }) },
  ];
  return (
    <Box role="group" aria-label={t('cycle.group')} sx={{ borderTop: 1, borderColor: 'divider', mt: 0.5, pt: 0.75 }}>
      <Typography variant="caption" color="text.secondary" component="div">{t('cycle.group')}</Typography>
      {rows.map((r) => (
        <FormControlLabel
          key={r.id}
          sx={{ display: 'flex' }}
          control={<Switch size="small" checked={r.on} onChange={(e) => r.change(e.target.checked)} data-testid={`cycle-${r.id}-switch`} />}
          label={<Typography variant="body2">{t(`cycle.switch.${r.id}`)}</Typography>}
        />
      ))}
      {poi && (
        <Box role="group" aria-label={t('cycle.filter')} data-testid="cycle-poi-filter" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, my: 0.5 }}>
          {CYCLE_POI_TYPES.map((type) => {
            const on = active.includes(type);
            return (
              <Chip
                key={type}
                size="small"
                icon={<SvgIcon><path d={POI_ICONS[type]} /></SvgIcon>}
                label={t(`cycle.poi.${type}`)}
                color={on ? 'primary' : 'default'}
                variant={on ? 'filled' : 'outlined'}
                aria-pressed={on}
                onClick={() => set({ cyclePoiTypes: { ...types, [type]: !on } })}
                data-testid={`cycle-poi-${type}`}
              />
            );
          })}
        </Box>
      )}
      {!ready && (
        <Typography variant="caption" color="text.secondary" component="div" data-testid="cycle-not-ready">{t('cycle.notReady')}</Typography>
      )}
    </Box>
  );
}
