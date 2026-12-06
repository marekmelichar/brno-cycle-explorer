import { Box, CircularProgress, Paper, Tooltip, Typography, useMediaQuery } from '@mui/material';
import { SLOPE_CLASSES } from '@bce/geo';
import type { UseQueryResult } from '@tanstack/react-query';
import type { RouteSlope } from '../../hooks/useRouteSlope';
import { useI18n } from '../../i18n';

/** Map legend for the slope colour mode: classes with the length of route in each. */
export function SlopeLegend({ slope }: { slope: UseQueryResult<RouteSlope> }) {
  const { t, lang } = useI18n();
  const nf = new Intl.NumberFormat(lang === 'cs' ? 'cs-CZ' : 'en-GB', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const d = slope.data;
  // phones: the bottom sheet covers the lower map, so a compact bar sits at the top instead
  const mobile = useMediaQuery('(max-width:899px)');
  const total = d ? Object.values(d.lengthByClass).reduce((a, b) => a + b, 0) : 0;
  const sum = (ids: string[]) => ids.reduce((a, id) => a + (d?.lengthByClass[id] ?? 0), 0);
  return (
    <Paper
      elevation={3}
      data-testid="slope-legend"
      sx={
        mobile
          ? { position: 'absolute', left: 10, top: 10, zIndex: 2, px: 1.25, py: 0.75, width: 'calc(100% - 80px)', maxWidth: 320 }
          : { position: 'absolute', left: 10, bottom: 40, zIndex: 2, px: 1.25, py: 1, minWidth: 190, maxWidth: 'calc(100% - 80px)' }
      }
    >
      <Typography variant="caption" component="div" sx={{ fontWeight: 600, mb: 0.5 }}>
        {t('slope.title')}
      </Typography>
      {slope.isPending && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <CircularProgress size={12} />
          <Typography variant="caption">{t('slope.loading')}</Typography>
        </Box>
      )}
      {slope.isError && (
        <Typography variant="caption" color="error" component="div">
          {t('slope.error')}
        </Typography>
      )}
      {d && mobile && (
        <>
          <Box sx={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', mb: 0.5 }} aria-hidden="true">
            {SLOPE_CLASSES.filter((c) => (d.lengthByClass[c.id] ?? 0) > 0).map((c) => (
              <Tooltip key={c.id} title={`${t(`slope.class.${c.id}`)} ${t(`slope.range.${c.id}`)}`}>
                <Box sx={{ bgcolor: c.color, flexGrow: d.lengthByClass[c.id] / total }} />
              </Tooltip>
            ))}
          </Box>
          <Typography variant="caption" component="div" sx={{ fontVariantNumeric: 'tabular-nums' }}>
            {t('slope.summary', {
              down: nf.format(sum(['steep_down', 'down']) / 1000),
              flat: nf.format(sum(['flat']) / 1000),
              up: nf.format(sum(['gentle', 'moderate', 'steep', 'very_steep']) / 1000),
              steep: nf.format(sum(['steep', 'very_steep']) / 1000),
            })}
          </Typography>
        </>
      )}
      {d &&
        !mobile &&
        [...SLOPE_CLASSES].reverse().map((c) => {
          const m = d.lengthByClass[c.id] ?? 0;
          return (
            <Box key={c.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, opacity: m > 0 ? 1 : 0.45 }}>
              <Box sx={{ width: 18, height: 6, borderRadius: 3, bgcolor: c.color, flexShrink: 0 }} />
              <Typography variant="caption" sx={{ flex: 1 }}>
                {t(`slope.class.${c.id}`)} <Box component="span" sx={{ color: 'text.secondary' }}>{t(`slope.range.${c.id}`)}</Box>
              </Typography>
              <Typography variant="caption" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {nf.format(m / 1000)} km
              </Typography>
            </Box>
          );
        })}
      {d && d.coverage < 0.95 && (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
          {t('slope.partial')}
        </Typography>
      )}
    </Paper>
  );
}
