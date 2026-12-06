import { useState } from 'react';
import { Box, ButtonBase, ClickAwayListener, FormControlLabel, Paper, Switch, Typography } from '@mui/material';
import TerrainIcon from '@mui/icons-material/Terrain';
import { useAppStore } from '../../store/useAppStore';
import { useAppConfig } from '../../hooks/data';
import { useI18n } from '../../i18n';

/** Map control: relief shading on/off and 3D terrain (tilted camera). Hidden without terrain tiles. */
export function TerrainButton() {
  const { data: config } = useAppConfig();
  const hillshade = useAppStore((s) => s.hillshade);
  const terrain3d = useAppStore((s) => s.terrain3d);
  const set = useAppStore((s) => s.set);
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  if (!config?.terrain) return null;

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
            borderRadius: '4px',
            bgcolor: terrain3d ? '#7c5a2e' : '#fff',
            color: terrain3d ? '#fff' : '#333',
            boxShadow: '0 0 0 2px rgba(0,0,0,0.1)',
          }}
        >
          <TerrainIcon sx={{ fontSize: 20 }} />
        </ButtonBase>
        {open && (
          <Paper elevation={8} data-testid="terrain-panel" sx={{ position: 'absolute', right: 40, top: 0, width: 250, px: 2, py: 1 }}>
            <FormControlLabel
              control={<Switch size="small" checked={hillshade} onChange={(e) => set({ hillshade: e.target.checked })} />}
              label={<Typography variant="body2">{t('terrain.hillshade')}</Typography>}
            />
            <FormControlLabel
              control={<Switch size="small" checked={terrain3d} onChange={(e) => set({ terrain3d: e.target.checked })} data-testid="terrain-3d-switch" />}
              label={<Typography variant="body2">{t('terrain.threeD')}</Typography>}
            />
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
              {t('terrain.hint')}
            </Typography>
          </Paper>
        )}
      </Box>
    </ClickAwayListener>
  );
}
