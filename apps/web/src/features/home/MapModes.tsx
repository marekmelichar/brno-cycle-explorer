import { Box, ButtonBase } from '@mui/material';
import { useAppConfig } from '../../hooks/data';
import { useI18n } from '../../i18n';
import { MAP_MODES, currentMode, type MapMode } from '../../services/mapModes';
import { useAppStore } from '../../store/useAppStore';
import { FONT_HEAD } from '../../theme';

const MODES = Object.keys(MAP_MODES) as MapMode[];

/** Switch of what the map is for: city paths, marked routes with stops, or the surface of ways. */
export function MapModes() {
  const { t } = useI18n();
  const { data: config } = useAppConfig();
  const showInfra = useAppStore((s) => s.showInfra);
  const showCycleRoutes = useAppStore((s) => s.showCycleRoutes);
  const showCycleSurface = useAppStore((s) => s.showCycleSurface);
  const showCyclePoi = useAppStore((s) => s.showCyclePoi);
  const set = useAppStore((s) => s.set);
  const mode = currentMode({ showInfra, showCycleRoutes, showCycleSurface, showCyclePoi });
  // trips and gravel are drawn from the OSM cycling overlay, which a server may not have
  if (!config?.cycle.available) return null;
  return (
    <Box role="group" aria-label={t('home.modes')} data-testid="map-modes" sx={{ display: 'flex' }}>
      {MODES.map((m) => {
        const on = m === mode;
        return (
          <ButtonBase
            key={m}
            aria-pressed={on}
            onClick={() => set(MAP_MODES[m])}
            data-testid={`mode-${m}`}
            sx={{
              flex: 1,
              height: 48,
              px: 1.5,
              fontFamily: FONT_HEAD,
              fontWeight: 700,
              fontSize: 21,
              whiteSpace: 'nowrap',
              bgcolor: on ? 'primary.main' : 'transparent',
              color: on ? 'primary.contrastText' : 'text.primary',
              '&:hover': { bgcolor: on ? 'primary.main' : 'action.hover' },
              '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 },
            }}
          >
            {t(`home.mode.${m}`)}
          </ButtonBase>
        );
      })}
    </Box>
  );
}
