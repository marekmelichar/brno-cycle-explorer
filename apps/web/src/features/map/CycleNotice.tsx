import { Button, Paper, Typography } from '@mui/material';
import type { AppConfig } from '@bce/shared';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { POI_MIN_ZOOM, SPOT_MIN_ZOOM, SURFACE_MIN_ZOOM, TRAIL_MIN_ZOOM } from './cycleLayers';

/** Why a switched-on layer of the OSM cycling overlay is not on the map. The legend itself is in the menu. */
export function CycleNotice({ cfg, zoom, failed, onRetry }: { cfg: AppConfig['cycle']; zoom: number; failed: boolean; onRetry: () => void }) {
  const { t } = useI18n();
  const routes = useAppStore((s) => s.showCycleRoutes);
  const surface = useAppStore((s) => s.showCycleSurface);
  const poi = useAppStore((s) => s.showCyclePoi);
  const spots = useAppStore((s) => s.showCycleSpots);
  const trails = useAppStore((s) => s.showCycleTrails);
  if (!routes && !surface && !poi && !spots && !trails) return null;
  const paper = { px: 1.25, py: 0.75, maxWidth: 300 };
  if (!cfg.ready) return <Paper elevation={3} role="status" data-testid="cycle-status" sx={paper}><Typography variant="caption" component="div">{t('cycle.notReady')}</Typography></Paper>;
  if (failed) {
    return (
      <Paper elevation={3} role="alert" data-testid="cycle-status" sx={paper}>
        <Typography variant="caption" component="div">{t('cycle.failed')}</Typography>
        <Button onClick={onRetry} data-testid="cycle-retry">{t('map.again')}</Button>
      </Paper>
    );
  }
  const hidden = [surface && zoom < SURFACE_MIN_ZOOM && t('cycle.zoomSurface'), poi && zoom < POI_MIN_ZOOM && t('cycle.zoomPoi'), (trails && zoom < TRAIL_MIN_ZOOM || spots && zoom < SPOT_MIN_ZOOM) && t('cycle.zoomSpots')].filter(Boolean);
  if (!hidden.length) return null;
  return <Paper elevation={3} role="status" data-testid="cycle-zoom-hint" sx={paper}><Typography variant="caption" component="div">{hidden.join(' ')}</Typography></Paper>;
}
