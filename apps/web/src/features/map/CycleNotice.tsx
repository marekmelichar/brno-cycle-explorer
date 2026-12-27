import { Button, Paper, Typography } from '@mui/material';
import type { AppConfig } from '@bce/shared';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';

/** The OSM cycling overlay is switched on but could not be loaded. What only needs a closer look is said by CycleHint. */
export function CycleNotice({ cfg, failed, onRetry }: { cfg: AppConfig['cycle']; failed: boolean; onRetry: () => void }) {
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
  return null;
}
