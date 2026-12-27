import { useState } from 'react';
import { Button, ButtonBase, IconButton, Paper, Typography, useMediaQuery } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { POI_MIN_ZOOM, SPOT_MIN_ZOOM, SURFACE_MIN_ZOOM, TRAIL_MIN_ZOOM } from './cycleLayers';

type Shown = { surface: boolean; poi: boolean; trails: boolean; spots: boolean };

/** Switched-on layers that show only from a closer look, and the zoom at which all of them do. */
export function zoomHint(on: Shown, zoom: number) {
  const far = (is: boolean, min: number) => is && zoom < min;
  const surface = far(on.surface, SURFACE_MIN_ZOOM);
  const poi = far(on.poi, POI_MIN_ZOOM);
  const trails = far(on.trails, TRAIL_MIN_ZOOM);
  const spots = far(on.spots, SPOT_MIN_ZOOM);
  const texts = [surface && 'cycle.zoomSurface', poi && 'cycle.zoomPoi', (trails || spots) && 'cycle.zoomSpots'].filter((x) => x !== false);
  if (!texts.length) return null;
  return { texts, zoom: Math.max(surface ? SURFACE_MIN_ZOOM : 0, poi ? POI_MIN_ZOOM : 0, trails ? TRAIL_MIN_ZOOM : 0, spots ? SPOT_MIN_ZOOM : 0) };
}

/** Next to the legend: one button that says what is not visible yet and zooms in to it. */
export function CycleHint({ zoom, onZoom }: { zoom: number; onZoom: (zoom: number) => void }) {
  const surface = useAppStore((s) => s.showCycleSurface);
  const poi = useAppStore((s) => s.showCyclePoi);
  const trails = useAppStore((s) => s.showCycleTrails);
  const spots = useAppStore((s) => s.showCycleSpots);
  const hint = zoomHint({ surface, poi, trails, spots }, zoom);
  return hint && <Hint texts={hint.texts} onZoom={() => onZoom(hint.zoom)} />;
}

function Hint({ texts, onZoom }: { texts: NonNullable<ReturnType<typeof zoomHint>>['texts']; onZoom: () => void }) {
  const { t } = useI18n();
  const desktop = useMediaQuery('(min-width:900px)');
  const legendOpen = useAppStore((s) => s.legendOpen);
  const set = useAppStore((s) => s.set);
  const [wanted, setOpen] = useState(false);
  // a phone has room for one of them
  const open = wanted && (desktop || !legendOpen);
  const label = t(open ? 'cycle.hintHide' : 'cycle.hintShow');
  if (!open)
    return (
      <ButtonBase
        onClick={() => {
          setOpen(true);
          if (!desktop) set({ legendOpen: false });
        }}
        aria-expanded={false}
        aria-label={label}
        title={label}
        data-testid="cycle-hint-toggle"
        sx={{
          width: { xs: 44, md: 40 },
          height: { xs: 44, md: 40 },
          flexShrink: 0,
          borderRadius: '2px',
          bgcolor: 'background.paper',
          color: 'text.primary',
          boxShadow: '0 0 0 1px var(--bce-edge)',
          '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: 2 },
        }}
      >
        <ZoomInIcon sx={{ fontSize: 22 }} />
      </ButtonBase>
    );
  return (
    <Paper role="status" data-testid="cycle-zoom-hint" sx={{ width: 256, minWidth: 0, borderRadius: '2px', border: '1px solid var(--bce-edge)', boxShadow: 'none', display: 'flex', alignItems: 'flex-start', pl: 1.5 }}>
      <Typography component="div" sx={{ flex: 1, fontSize: 15, lineHeight: 1.35, pt: 1.25, pb: 0.5 }}>
        {texts.map((k) => <div key={k}>{t(k)}</div>)}
        <Button variant="outlined" onClick={onZoom} data-testid="cycle-hint-zoom" sx={{ mt: 1, mb: 0.75, minHeight: { xs: 44, md: 36 } }}>{t('cycle.zoomTo')}</Button>
      </Typography>
      <IconButton onClick={() => setOpen(false)} aria-label={label} aria-expanded title={label} data-testid="cycle-hint-toggle" sx={{ width: 44, height: 44, color: 'text.primary' }}>
        <CloseIcon />
      </IconButton>
    </Paper>
  );
}
