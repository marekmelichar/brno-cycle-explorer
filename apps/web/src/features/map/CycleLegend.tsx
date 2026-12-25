import { Box, Button, Paper, SvgIcon, Typography, useMediaQuery } from '@mui/material';
import { SURFACE_CLASSES } from '@bce/geo';
import type { AppConfig } from '@bce/shared';
import { useI18n } from '../../i18n';
import { fmtDate } from '../../services/format';
import { useAppStore } from '../../store/useAppStore';
import { CYCLE_COLORS, POI_ICONS, POI_MIN_ZOOM, SURFACE_DASH, SURFACE_MIN_ZOOM, SURFACE_WIDTH, activePoiTypes } from './cycleLayers';

/** Sample of a map line on the colour of the map, so light lines of the dark map stay visible. */
function Sample({ color, width, dash, opacity = 0.9, dark }: { color: string; width: number; dash?: [number, number] | null; opacity?: number; dark: boolean }) {
  return (
    <svg width={30} height={12} aria-hidden="true" style={{ flexShrink: 0, background: dark ? '#232726' : '#fbfbf8', borderRadius: 2 }}>
      <line x1={2} y1={6} x2={28} y2={6} stroke={color} strokeOpacity={opacity} strokeWidth={width} strokeDasharray={dash?.map((d) => d * width).join(' ')} />
    </svg>
  );
}

const Item = ({ children }: { children: React.ReactNode }) => <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>{children}</Box>;

/** Legend and status of the OSM cycling overlay. */
export function CycleLegend({ cfg, zoom, dark, failed, onRetry }: { cfg: AppConfig['cycle']; zoom: number; dark: boolean; failed: boolean; onRetry: () => void }) {
  const { t } = useI18n();
  const mobile = useMediaQuery('(max-width:899px)');
  const routes = useAppStore((s) => s.showCycleRoutes);
  const surface = useAppStore((s) => s.showCycleSurface);
  const poi = useAppStore((s) => s.showCyclePoi);
  const types = useAppStore((s) => s.cyclePoiTypes);
  if (!routes && !surface && !poi) return null;
  const colors = CYCLE_COLORS[dark ? 'dark' : 'light'];
  const surfaceHidden = surface && zoom < SURFACE_MIN_ZOOM;
  const poiHidden = poi && zoom < POI_MIN_ZOOM;
  const small = { fontSize: 10.5 };
  return (
    <Paper elevation={3} data-testid="cycle-legend" sx={{ px: 1.25, py: 0.75, maxWidth: 300 }}>
      <Typography variant="caption" component="div" sx={{ fontWeight: 600 }}>{t('cycle.legendTitle')}</Typography>
      {!cfg.ready ? (
        <Typography variant="caption" component="div" role="status" data-testid="cycle-status">{t('cycle.notReady')}</Typography>
      ) : failed ? (
        <Box role="alert" data-testid="cycle-status">
          <Typography variant="caption" component="div">{t('cycle.failed')}</Typography>
          <Button size="small" onClick={onRetry} data-testid="cycle-retry">{t('map.again')}</Button>
        </Box>
      ) : (
        <>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1.25, rowGap: 0.25, mt: 0.25 }}>
            {routes && (
              <Item>
                <Sample color={colors.route} width={8} opacity={0.55} dark={dark} />
                <Typography variant="caption" sx={small}>{t('cycle.legendRoute')}</Typography>
              </Item>
            )}
            {surface && !surfaceHidden && SURFACE_CLASSES.map((c) => (
              <Item key={c}>
                <Sample color={colors[c]} width={SURFACE_WIDTH[c] * 1.2} dash={SURFACE_DASH[c]} dark={dark} />
                <Typography variant="caption" sx={small}>{t(`cycle.surfaceClass.${c}`)}</Typography>
              </Item>
            ))}
            {poi && !poiHidden && !mobile && activePoiTypes(types).map((p) => (
              <Item key={p}>
                <SvgIcon sx={{ fontSize: 14 }}><path d={POI_ICONS[p]} /></SvgIcon>
                <Typography variant="caption" sx={small}>{t(`cycle.poi.${p}`)}</Typography>
              </Item>
            ))}
          </Box>
          {surfaceHidden && <Typography variant="caption" component="div" sx={small}>{t('cycle.zoomSurface')}</Typography>}
          {poiHidden && <Typography variant="caption" component="div" sx={small}>{t('cycle.zoomPoi')}</Typography>}
          <Typography variant="caption" color="text.secondary" component="div" sx={small} data-testid="cycle-data-date">
            {t('cycle.dataDate', { date: fmtDate(cfg.dataDate) })}
          </Typography>
        </>
      )}
    </Paper>
  );
}
