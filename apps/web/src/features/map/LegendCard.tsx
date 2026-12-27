import { Box, ButtonBase, IconButton, Paper, Typography, useMediaQuery } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import LegendIcon from '@mui/icons-material/FormatListBulleted';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { FONT, FONT_HEAD } from '../../theme';
import { MapLegend } from '../menu/MapLegend';
import { usePanelHidden } from './MenuButton';

/** Legend right on the map, shown and hidden by one button. Not while the menu shows the same one. */
export function LegendCard() {
  const { t } = useI18n();
  const desktop = useMediaQuery('(min-width:900px)');
  const hidden = usePanelHidden();
  const inMenu = useAppStore((s) => s.tab === 'menu') && !hidden;
  const open = useAppStore((s) => s.legendOpen);
  const set = useAppStore((s) => s.set);
  if (inMenu) return null;
  if (!open)
    return (
      <ButtonBase
        onClick={() => set({ legendOpen: true })}
        aria-expanded={false}
        aria-label={t('menu.legend')}
        title={t('menu.legend')}
        data-testid="legend-toggle"
        sx={{
          height: { xs: 44, md: 40 },
          minWidth: 44,
          flexShrink: 0,
          px: 1.25,
          gap: 1,
          fontFamily: FONT,
          fontWeight: 600,
          fontSize: 15,
          borderRadius: '2px',
          bgcolor: 'background.paper',
          color: 'text.primary',
          boxShadow: '0 0 0 1px var(--bce-edge)',
          '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: 2 },
        }}
      >
        <LegendIcon sx={{ fontSize: 20 }} />
        {desktop && t('menu.legend')}
      </ButtonBase>
    );
  return (
    <Paper
      component="section"
      aria-label={t('menu.legend')}
      data-testid="legend-card"
      sx={{ width: 300, minWidth: 0, maxWidth: '100%', borderRadius: '2px', border: '1px solid var(--bce-edge)', boxShadow: 'none', display: 'flex', flexDirection: 'column', maxHeight: { xs: 'max(160px, calc(100dvh - var(--bce-sheet-height, 0px) - 120px))', md: 'min(60vh, 560px)' } }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', pl: 1.5, flexShrink: 0 }}>
        <Typography component="h2" sx={{ flex: 1, fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 21, lineHeight: 1 }}>{t('menu.legend')}</Typography>
        <IconButton onClick={() => set({ legendOpen: false })} aria-label={t('menu.legendHide')} aria-expanded title={t('menu.legendHide')} data-testid="legend-toggle" sx={{ width: 44, height: 44, color: 'text.primary' }}>
          <CloseIcon />
        </IconButton>
      </Box>
      <Box tabIndex={0} sx={{ overflow: 'auto', px: 1.5, pb: 1.25, fontSize: 15 }}><MapLegend compact /></Box>
    </Paper>
  );
}
