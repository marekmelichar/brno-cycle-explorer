import { Box, Typography } from '@mui/material';
import { SwitchRow } from '../../components/SwitchRow';
import { useAppConfig } from '../../hooks/data';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';

/** Map layers one by one: the OSM cycling overlay, relief, 3D terrain, traffic noise and live traffic. */
export function MapLayers() {
  const { t } = useI18n();
  const { data: config } = useAppConfig();
  const s = useAppStore();
  if (!config) return null;
  return (
    <Box data-testid="map-layers">
      {config.cycle.available && (
        <>
          <SwitchRow label={t('cycle.switch.routes')} checked={s.showCycleRoutes} onChange={(v) => s.set({ showCycleRoutes: v })} testid="cycle-routes-switch" />
          <SwitchRow label={t('cycle.switch.surface')} checked={s.showCycleSurface} onChange={(v) => s.set({ showCycleSurface: v })} testid="cycle-surface-switch" />
          <SwitchRow label={t('cycle.switch.poi')} checked={s.showCyclePoi} onChange={(v) => s.set({ showCyclePoi: v })} testid="cycle-poi-switch" />
          <SwitchRow label={t('cycle.switch.spots')} checked={s.showCycleSpots} onChange={(v) => s.set({ showCycleSpots: v })} testid="cycle-spots-switch" />
          <SwitchRow label={t('cycle.switch.trails')} checked={s.showCycleTrails} onChange={(v) => s.set({ showCycleTrails: v })} testid="cycle-trails-switch" />
        </>
      )}
      {config.traffic.available && <SwitchRow label={t('terrain.traffic')} checked={s.showTraffic} onChange={(v) => s.set({ showTraffic: v })} testid="traffic-switch" />}
      {config.noise.available && <SwitchRow label={t('terrain.noise')} checked={s.showNoise} onChange={(v) => s.set({ showNoise: v })} testid="noise-switch" />}
      {config.terrain && (
        <>
          <SwitchRow label={t('terrain.hillshade')} checked={s.hillshade} onChange={(v) => s.set({ hillshade: v })} />
          <SwitchRow label={t('terrain.threeD')} checked={s.terrain3d} onChange={(v) => s.set({ terrain3d: v })} testid="terrain-3d-switch" />
          {s.terrain3d && <Typography variant="caption" color="text.secondary" component="p">{t('terrain.hint')}</Typography>}
        </>
      )}
    </Box>
  );
}
