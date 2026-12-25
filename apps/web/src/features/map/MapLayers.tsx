import { Box, FormControlLabel, Switch, Typography } from '@mui/material';
import { useAppStore } from '../../store/useAppStore';
import { useAppConfig } from '../../hooks/data';
import { useI18n } from '../../i18n';
import { CycleSwitches } from './CycleSwitches';

/** Switches of the map layers: relief shading, 3D terrain (tilted camera), traffic noise, live traffic and the OSM cycling overlay. */
export function MapLayers() {
  const { data: config } = useAppConfig();
  const hillshade = useAppStore((s) => s.hillshade);
  const terrain3d = useAppStore((s) => s.terrain3d);
  const showNoise = useAppStore((s) => s.showNoise);
  const showTraffic = useAppStore((s) => s.showTraffic);
  const set = useAppStore((s) => s.set);
  const { t } = useI18n();
  const terrain = !!config?.terrain;
  const noise = !!config?.noise.available;
  const traffic = !!config?.traffic.available;
  const cycle = !!config?.cycle.available;
  if (!terrain && !noise && !traffic && !cycle) return null;
  return (
    <Box data-testid="map-layers" sx={{ '& .MuiFormControlLabel-root': { display: 'flex', minHeight: 44, mr: 0 } }}>
      {terrain && (
        <>
          <FormControlLabel
            control={<Switch size="small" checked={hillshade} onChange={(e) => set({ hillshade: e.target.checked })} />}
            label={<Typography variant="body2">{t('terrain.hillshade')}</Typography>}
          />
          <FormControlLabel
            control={<Switch size="small" checked={terrain3d} onChange={(e) => set({ terrain3d: e.target.checked })} data-testid="terrain-3d-switch" />}
            label={<Typography variant="body2">{t('terrain.threeD')}</Typography>}
          />
        </>
      )}
      {noise && (
        <FormControlLabel
          control={<Switch size="small" checked={showNoise} onChange={(e) => set({ showNoise: e.target.checked })} data-testid="noise-switch" />}
          label={<Typography variant="body2">{t('terrain.noise')}</Typography>}
        />
      )}
      {traffic && (
        <FormControlLabel
          control={<Switch size="small" checked={showTraffic} onChange={(e) => set({ showTraffic: e.target.checked })} data-testid="traffic-switch" />}
          label={<Typography variant="body2">{t('terrain.traffic')}</Typography>}
        />
      )}
      {cycle && <CycleSwitches ready={config.cycle.ready} />}
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
        {terrain ? t('terrain.hint') : t('noise.mapHint')}
      </Typography>
    </Box>
  );
}
