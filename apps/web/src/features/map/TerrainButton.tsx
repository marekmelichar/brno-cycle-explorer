import { useState } from 'react';
import { Box, ButtonBase, ClickAwayListener, FormControlLabel, Paper, Switch, Typography } from '@mui/material';
import LayersIcon from '@mui/icons-material/Layers';
import { useAppStore } from '../../store/useAppStore';
import { useAppConfig } from '../../hooks/data';
import { useI18n } from '../../i18n';
import { CycleSwitches } from './CycleSwitches';

/** Map control "map layers": relief shading, 3D terrain (tilted camera), traffic noise, live traffic and the OSM cycling overlay. */
export function TerrainButton() {
  const { data: config } = useAppConfig();
  const hillshade = useAppStore((s) => s.hillshade);
  const terrain3d = useAppStore((s) => s.terrain3d);
  const showNoise = useAppStore((s) => s.showNoise);
  const showTraffic = useAppStore((s) => s.showTraffic);
  const showCycle = useAppStore((s) => s.showCycleRoutes || s.showCycleSurface || s.showCyclePoi);
  const set = useAppStore((s) => s.set);
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  const terrain = !!config?.terrain;
  const noise = !!config?.noise.available;
  const traffic = !!config?.traffic.available;
  const cycle = !!config?.cycle.available;
  if (!terrain && !noise && !traffic && !cycle) return null;
  const active = terrain3d || showNoise || showTraffic || (cycle && showCycle);

  return (
    <ClickAwayListener onClickAway={() => setOpen(false)}>
      <Box sx={{ position: 'absolute', right: 10, top: 190, zIndex: 3 }}>
        <ButtonBase
          onClick={() => setOpen(!open)}
          aria-label={t('terrain.button')}
          aria-expanded={open}
          title={t('terrain.button')}
          data-testid="terrain-button"
          sx={{
            width: 32,
            height: 32,
            borderRadius: '2px',
            bgcolor: active ? 'primary.main' : 'background.paper',
            color: active ? 'primary.contrastText' : 'text.primary',
            boxShadow: '0 0 0 1.5px var(--bce-ink)',
          }}
        >
          <LayersIcon sx={{ fontSize: 20 }} />
        </ButtonBase>
        {open && (
          <Paper elevation={8} data-testid="terrain-panel" sx={{ position: 'absolute', right: 40, top: 0, width: 250, px: 2, py: 1, maxHeight: { xs: 'calc(100dvh - 330px)', md: 'calc(100dvh - 280px)' }, minHeight: 160, overflowY: 'auto' }}>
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
          </Paper>
        )}
      </Box>
    </ClickAwayListener>
  );
}
