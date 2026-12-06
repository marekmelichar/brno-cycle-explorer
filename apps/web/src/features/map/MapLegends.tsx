import type { ReactNode } from 'react';
import { Box, CircularProgress, Paper, Tooltip, Typography, useMediaQuery } from '@mui/material';
import { NOISE_BANDS, SLOPE_CLASSES } from '@bce/geo';
import type { UseQueryResult } from '@tanstack/react-query';
import type { RouteClasses } from '../../hooks/useRouteSlope';
import { useI18n } from '../../i18n';

const useMobile = () => useMediaQuery('(max-width:899px)');

/**
 * Column of map legends. Desktop: bottom-left above the scale bar. Phones: top-left under the
 * weather chip, because the bottom sheet covers the lower part of the map.
 */
export function LegendStack({ children }: { children: ReactNode }) {
  const mobile = useMobile();
  return (
    <Box
      data-testid="legend-stack"
      sx={{
        position: 'absolute',
        left: 10,
        zIndex: 2,
        display: 'flex',
        gap: 1,
        maxWidth: mobile ? 'calc(100% - 80px)' : 300,
        pointerEvents: 'none',
        '& > *': { pointerEvents: 'auto' },
        ...(mobile ? { top: 52, flexDirection: 'column', width: 'calc(100% - 80px)' } : { bottom: 40, flexDirection: 'column-reverse' }),
      }}
    >
      {children}
    </Box>
  );
}

interface ClassDef {
  id: string;
  color: string;
}

interface RouteLegendProps {
  testId: string;
  title: string;
  classes: ClassDef[];
  /** i18n prefix: `${prefix}.class.<id>` and `${prefix}.range.<id>` */
  prefix: string;
  query: UseQueryResult<RouteClasses>;
  /** One-line summary for the compact (phone) version. */
  summary: (km: (ids: string[]) => string) => string;
}

/** Legend for a route coloured by classes: km per class (desktop) or a share bar + one line (phone). */
function RouteClassLegend({ testId, title, classes, prefix, query, summary }: RouteLegendProps) {
  const { t, lang } = useI18n();
  const mobile = useMobile();
  const nf = new Intl.NumberFormat(lang === 'cs' ? 'cs-CZ' : 'en-GB', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const d = query.data;
  const total = d ? Object.values(d.lengthByClass).reduce((a, b) => a + b, 0) : 0;
  const km = (ids: string[]) => nf.format(ids.reduce((a, id) => a + (d?.lengthByClass[id] ?? 0), 0) / 1000);
  return (
    <Paper elevation={3} data-testid={testId} sx={{ px: 1.25, py: mobile ? 0.75 : 1, minWidth: mobile ? 0 : 190 }}>
      <Typography variant="caption" component="div" sx={{ fontWeight: 600, mb: 0.5 }}>
        {title}
      </Typography>
      {query.isPending && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <CircularProgress size={12} />
          <Typography variant="caption">{t(`${prefix}.loading`)}</Typography>
        </Box>
      )}
      {query.isError && (
        <Typography variant="caption" color="error" component="div">
          {t(`${prefix}.error`)}
        </Typography>
      )}
      {d && mobile && (
        <>
          <Box sx={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', mb: 0.5 }} aria-hidden="true">
            {classes
              .filter((c) => (d.lengthByClass[c.id] ?? 0) > 0)
              .map((c) => (
                <Tooltip key={c.id} title={`${t(`${prefix}.class.${c.id}`)} ${t(`${prefix}.range.${c.id}`)}`}>
                  <Box sx={{ bgcolor: c.color, flexGrow: d.lengthByClass[c.id] / total }} />
                </Tooltip>
              ))}
          </Box>
          <Typography variant="caption" component="div" sx={{ fontVariantNumeric: 'tabular-nums' }}>
            {summary(km)}
          </Typography>
        </>
      )}
      {d &&
        !mobile &&
        [...classes].reverse().map((c) => {
          const m = d.lengthByClass[c.id] ?? 0;
          return (
            <Box key={c.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, opacity: m > 0 ? 1 : 0.45 }}>
              <Box sx={{ width: 18, height: 6, borderRadius: 3, bgcolor: c.color, flexShrink: 0 }} />
              <Typography variant="caption" sx={{ flex: 1 }}>
                {t(`${prefix}.class.${c.id}`)}{' '}
                <Box component="span" sx={{ color: 'text.secondary' }}>
                  {t(`${prefix}.range.${c.id}`)}
                </Box>
              </Typography>
              <Typography variant="caption" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {nf.format(m / 1000)} km
              </Typography>
            </Box>
          );
        })}
      {d && d.coverage < 0.95 && (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
          {t(`${prefix}.partial`)}
        </Typography>
      )}
    </Paper>
  );
}

export function SlopeLegend({ query }: { query: UseQueryResult<RouteClasses> }) {
  const { t } = useI18n();
  return (
    <RouteClassLegend
      testId="slope-legend"
      title={t('slope.title')}
      classes={SLOPE_CLASSES}
      prefix="slope"
      query={query}
      summary={(km) =>
        t('slope.summary', {
          up: km(['gentle', 'moderate', 'steep', 'very_steep']),
          steep: km(['steep', 'very_steep']),
          flat: km(['flat']),
          down: km(['steep_down', 'down']),
        })
      }
    />
  );
}

export function RouteNoiseLegend({ query }: { query: UseQueryResult<RouteClasses> }) {
  const { t } = useI18n();
  return (
    <RouteClassLegend
      testId="route-noise-legend"
      title={t('noise.routeTitle')}
      classes={NOISE_BANDS}
      prefix="noise"
      query={query}
      summary={(km) =>
        t('noise.summary', {
          quiet: km(['quiet', 'db50']),
          mid: km(['db55', 'db60']),
          loud: km(['db65', 'db70', 'db75', 'db80']),
        })
      }
    />
  );
}

/** Legend of the noise map layer: a compact colour scale. */
export function NoiseMapLegend({ zoomedOut }: { zoomedOut: boolean }) {
  const { t } = useI18n();
  const bands = NOISE_BANDS.filter((b) => b.id !== 'quiet');
  return (
    <Paper elevation={3} data-testid="noise-legend" sx={{ px: 1.25, py: 0.75 }}>
      <Typography variant="caption" component="div" sx={{ fontWeight: 600 }}>
        {t('noise.mapTitle')}
      </Typography>
      <Box sx={{ display: 'flex', mt: 0.5 }} aria-hidden="true">
        {bands.map((b) => (
          <Box key={b.id} sx={{ flex: 1, minWidth: 22 }}>
            <Box sx={{ height: 8, bgcolor: b.color, opacity: 0.8 }} />
            <Typography variant="caption" sx={{ fontSize: 10, color: 'text.secondary' }}>
              {b.min}
            </Typography>
          </Box>
        ))}
      </Box>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ fontSize: 10.5 }}>
        {zoomedOut ? t('noise.zoomIn') : t('noise.mapHint')}
      </Typography>
    </Paper>
  );
}
