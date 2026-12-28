import { Box, Button, Slider, Typography } from '@mui/material';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';

export const MIN_OVERLAY_OPACITY = 0.15;

/**
 * Opacity of the layers (cycle routes, infrastructure, surface), so the roads and street names
 * underneath show through as much as the user wants. A planned route always stays solid.
 */
export function OverlayOpacity() {
  const value = useAppStore((s) => s.overlayOpacity);
  const set = useAppStore((s) => s.set);
  const { t } = useI18n();
  return (
    <Box data-testid="opacity-panel">
      <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 44 }}>
        <Typography variant="body2" id="overlay-opacity-label" sx={{ flex: 1 }}>
          {t('opacity.label')} <b>{Math.round(value * 100)} %</b>
        </Typography>
        <Button onClick={() => set({ overlayOpacity: 1 })} disabled={value > 0.999} sx={{ minHeight: 44 }}>100 %</Button>
      </Box>
      <Box sx={{ px: 1 }}>
        <Slider min={MIN_OVERLAY_OPACITY} max={1} step={0.05} value={value} onChange={(_, v) => set({ overlayOpacity: v as number })} aria-labelledby="overlay-opacity-label" valueLabelDisplay="off" />
      </Box>
      <Typography variant="caption" color="text.secondary">{t('opacity.hint')}</Typography>
    </Box>
  );
}
