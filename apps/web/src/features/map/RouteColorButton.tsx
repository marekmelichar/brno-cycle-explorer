import { useState } from 'react';
import { Box, ButtonBase, ClickAwayListener, FormControlLabel, Paper, Radio, RadioGroup, Switch, Typography } from '@mui/material';
import PaletteIcon from '@mui/icons-material/Palette';
import { useAppStore, type RouteColorMode } from '../../store/useAppStore';
import { useAppConfig } from '../../hooks/data';
import { useI18n } from '../../i18n';

/** Solid route colour for the plain mode: magenta is not used by any infrastructure layer. */
export const SIMPLE_ROUTE_COLOR = '#e600a8';

const BUTTON_BG: Record<RouteColorMode, string> = {
  smart: '#fff',
  simple: SIMPLE_ROUTE_COLOR,
  slope: 'linear-gradient(135deg, #22c55e 0%, #facc15 45%, #dc2626 100%)',
  noise: 'linear-gradient(135deg, #16a34a 0%, #f59e0b 50%, #581c87 100%)',
};

/**
 * Map control (only with a route on the map): how the route is coloured (by infrastructure, one
 * plain colour, by gradient or by traffic noise) and whether dashes march along it in the direction of travel.
 */
export function RouteColorButton() {
  const hasRoute = useAppStore((s) => !!s.activeRoute);
  const mode = useAppStore((s) => s.routeColorMode);
  const flow = useAppStore((s) => s.routeFlow);
  const set = useAppStore((s) => s.set);
  const { data: config } = useAppConfig();
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  if (!hasRoute) return null;
  const available: Record<RouteColorMode, boolean> = { smart: true, simple: true, slope: !!config?.terrain, noise: !!config?.noise.available };
  const label = t('routeColor.button', { mode: t(`routeColor.mode.${mode}`) });

  return (
    <ClickAwayListener onClickAway={() => setOpen(false)}>
      <Box sx={{ position: 'absolute', right: 10, top: 228, zIndex: 3 }}>
        <ButtonBase
          onClick={() => setOpen(!open)}
          aria-label={label}
          aria-expanded={open}
          title={label}
          data-testid="route-color-button"
          sx={{
            width: 32,
            height: 32,
            borderRadius: '4px',
            boxShadow: '0 0 0 2px rgba(0,0,0,0.1)',
            background: BUTTON_BG[mode],
            color: mode === 'smart' ? '#333' : '#fff',
          }}
        >
          <PaletteIcon sx={{ fontSize: 20, filter: mode === 'slope' || mode === 'noise' ? 'drop-shadow(0 0 1px rgba(0,0,0,0.6))' : undefined }} />
        </ButtonBase>
        {open && (
          <Paper elevation={8} data-testid="route-color-panel" sx={{ position: 'absolute', right: 40, top: 0, width: 260, px: 2, py: 1 }}>
            <Typography variant="caption" color="text.secondary" component="div" id="route-color-label">
              {t('routeColor.title')}
            </Typography>
            <RadioGroup aria-labelledby="route-color-label" value={mode} onChange={(e) => set({ routeColorMode: e.target.value as RouteColorMode })}>
              {(['smart', 'simple', 'slope', 'noise'] as const).map((m) => (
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
            <FormControlLabel
              sx={{ mt: 0.5 }}
              control={<Switch size="small" checked={flow} onChange={(e) => set({ routeFlow: e.target.checked })} data-testid="route-flow-switch" />}
              label={<Typography variant="body2">{t('routeColor.flow')}</Typography>}
            />
          </Paper>
        )}
      </Box>
    </ClickAwayListener>
  );
}
