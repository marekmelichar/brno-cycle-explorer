import { Box, ButtonBase, Paper, Typography, useMediaQuery } from '@mui/material';
import { CATEGORY_ORDER, categoryLabel } from '@bce/shared';
import { LineSwatch } from '../../components/LineSwatch';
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
              height: 44,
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

/** Line styles of the city's cycling infrastructure that are switched on. */
export function InfraLegend() {
  const { lang } = useI18n();
  const showInfra = useAppStore((s) => s.showInfra);
  const visible = useAppStore((s) => s.visibleCategories);
  const shown = CATEGORY_ORDER.filter((c) => visible[c]);
  if (!showInfra || !shown.length) return null;
  return (
    <Box data-testid="infra-legend" sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1.5, rowGap: 0.25 }}>
      {shown.map((c) => (
        <Box key={c} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <LineSwatch category={c} width={24} />
          <Typography variant="caption">{categoryLabel(c, lang)}</Typography>
        </Box>
      ))}
    </Box>
  );
}

/** Desktop: the switch with the legend of city paths in the bottom-left corner of the map. */
export function MapModesCard() {
  const desktop = useMediaQuery('(min-width:900px)');
  const { data: config } = useAppConfig();
  const showInfra = useAppStore((s) => s.showInfra);
  const visible = useAppStore((s) => s.visibleCategories);
  if (!desktop || !config?.cycle.available) return null;
  const legend = showInfra && CATEGORY_ORDER.some((c) => visible[c]);
  return (
    <Paper elevation={3} sx={{ width: 400, maxWidth: '100%', overflow: 'hidden' }}>
      <MapModes />
      {legend && (
        <Box sx={{ px: 1.25, py: 0.75, borderTop: '1.5px solid', borderColor: 'text.primary' }}>
          <InfraLegend />
        </Box>
      )}
    </Paper>
  );
}
