import { useState } from 'react';
import { Box, ButtonBase, ClickAwayListener, FormControlLabel, Paper, Radio, RadioGroup, Typography } from '@mui/material';
import PaletteIcon from '@mui/icons-material/Palette';
import { routeColorModeOf, useAppStore, type RouteColorMode } from '../../store/useAppStore';
import { useAppConfig } from '../../hooks/data';
import { useI18n } from '../../i18n';

/** Solid route colour for the plain mode: the red of the topo design, used by no infrastructure category. */
export const SIMPLE_ROUTE_COLOR = '#d3122d';

const BUTTON_BG: Record<RouteColorMode, string> = {
  cars: 'var(--bce-paper)',
  smart: 'var(--bce-paper)',
  simple: SIMPLE_ROUTE_COLOR,
  slope: 'linear-gradient(135deg, #22c55e 0%, #facc15 45%, #dc2626 100%)',
  noise: 'linear-gradient(135deg, #16a34a 0%, #f59e0b 50%, #581c87 100%)',
};

/**
 * Map control (only with a route on the map): how the route is coloured (by cars, by infrastructure, one
 * plain colour, by gradient or by traffic noise).
 */
export function RouteColorButton() {
  const hasRoute = useAppStore((s) => !!s.activeRoute && (s.tripOpen || s.tab !== 'rides'));
  const mode = useAppStore(routeColorModeOf);
  const planned = useAppStore((s) => s.activeRoute?.kind === 'calculated');
  const set = useAppStore((s) => s.set);
  const { data: config } = useAppConfig();
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  if (!hasRoute) return null;
  const available: Record<RouteColorMode, boolean> = { cars: planned, smart: true, simple: true, slope: !!config?.terrain, noise: !!config?.noise.available };
  const label = t('routeColor.button', { mode: t(`routeColor.mode.${mode}`) });

  return (
    <ClickAwayListener onClickAway={() => setOpen(false)}>
      <Box sx={{ position: 'absolute', right: 10, top: { xs: 'calc(120px + var(--bce-turned, 0px) + env(safe-area-inset-top, 0px))', md: 246 }, zIndex: 3 }}>
        <ButtonBase
          onClick={() => setOpen(!open)}
          aria-label={label}
          aria-expanded={open}
          title={label}
          data-testid="route-color-button"
          sx={{
            width: { xs: 44, md: 40 },
            height: { xs: 44, md: 40 },
            borderRadius: '2px',
            boxShadow: '0 0 0 1px var(--bce-edge)',
            background: BUTTON_BG[mode],
            color: mode === 'smart' || mode === 'cars' ? 'var(--bce-ink)' : '#fff',
          }}
        >
          <PaletteIcon sx={{ fontSize: 20, filter: mode === 'slope' || mode === 'noise' ? 'drop-shadow(0 0 1px rgba(0,0,0,0.6))' : undefined }} />
        </ButtonBase>
        {open && (
          <Paper elevation={8} data-testid="route-color-panel" sx={{ position: 'absolute', right: 52, top: 0, width: 260, px: 2, py: 1 }}>
            <Typography variant="caption" color="text.secondary" component="div" id="route-color-label">
              {t('routeColor.title')}
            </Typography>
            <RadioGroup aria-labelledby="route-color-label" value={mode} onChange={(e) => set({ routeColorMode: e.target.value as RouteColorMode })}>
              {(['cars', 'smart', 'simple', 'slope', 'noise'] as const).map((m) => (
                <FormControlLabel
                  key={m}
                  value={m}
                  disabled={!available[m]}
                  control={<Radio size="small" />}
                  label={<Typography variant="body2">{t(`routeColor.mode.${m}`)}</Typography>}
                  data-testid={`route-color-${m}`}
                />
              ))}
            </RadioGroup>
          </Paper>
        )}
      </Box>
    </ClickAwayListener>
  );
}
