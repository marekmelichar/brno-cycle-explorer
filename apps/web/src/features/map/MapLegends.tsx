import { useEffect, useState, type ReactNode } from 'react';
import { Box, ButtonBase, CircularProgress, Paper, Tooltip, Typography, useMediaQuery } from '@mui/material';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { NOISE_BANDS, SLOPE_CLASSES } from '@bce/geo';
import type { UseQueryResult } from '@tanstack/react-query';
import type { RouteClasses } from '../../hooks/useRouteSlope';
import i18n, { useI18n } from '../../i18n';
import type { TrafficResponse } from '@bce/shared';
import { useAppStore } from '../../store/useAppStore';
import { TRAFFIC_KIND_COLORS, TRAFFIC_LEVEL_COLORS } from './basemapStyle';

const useMobile = () => useMediaQuery('(max-width:899px)');

/**
 * Column of map legends. Desktop: bottom-left above the scale bar. Phones: top-left under the
 * weather chip, because the bottom sheet covers the lower part of the map.
 */
export function LegendStack({ children }: { children: ReactNode }) {
  const mobile = useMobile();
  const bottom = useAttributionClearance(!mobile);
  return (
    <Box
      data-testid="legend-stack"
      sx={{
        position: 'absolute',
        // on desktop next to the handle of the side panel
        left: mobile ? 10 : 34,
        zIndex: 2,
        display: 'flex',
        gap: 1,
        maxWidth: mobile ? 'calc(100% - 80px)' : 'min(400px, calc(100% - 80px))',
        alignItems: 'flex-start',
        pointerEvents: 'none',
        '& > *': { pointerEvents: 'auto' },
        ...(mobile ? { top: 62, flexDirection: 'column', width: 'calc(100% - 80px)' } : { bottom, flexDirection: 'column-reverse' }),
      }}
    >
      {children}
    </Box>
  );
}

/**
 * Distance from the map's bottom edge that clears the attribution bar: with many data sources the
 * credits wrap to two or three lines and would otherwise run under the legends.
 */
function useAttributionClearance(enabled: boolean): number {
  const [bottom, setBottom] = useState(40);
  useEffect(() => {
    if (!enabled) return;
    let ro: ResizeObserver | null = null;
    // the map (and its controls) is created after this component mounts: wait for the control
    const attach = () => {
      const el = document.querySelector('.maplibregl-ctrl-bottom-right');
      if (!el) return false;
      const update = () => setBottom(Math.max(40, Math.round(el.getBoundingClientRect().height) + 12));
      update();
      ro = new ResizeObserver(update);
      ro.observe(el);
      return true;
    };
    const timer = attach() ? null : window.setInterval(() => attach() && window.clearInterval(timer!), 300);
    return () => {
      if (timer) window.clearInterval(timer);
      ro?.disconnect();
    };
  }, [enabled]);
  return bottom;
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
  const mobile = useMobile();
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
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {b.min}
            </Typography>
          </Box>
        ))}
      </Box>
      {/* phones: the description would cover too much map; the zoom hint is still needed */}
      {(zoomedOut || !mobile) && (
        <Typography variant="caption" color="text.secondary" component="div">
          {zoomedOut ? t('noise.zoomIn') : t('noise.mapHint')}
        </Typography>
      )}
    </Paper>
  );
}

export const roadName = (street: unknown) => {
  const s = typeof street === 'string' ? street.trim() : '';
  return /^\d+$/.test(s) ? i18n.t('traffic.road', { n: s }) : s; // Waze gives route numbers for unnamed roads
};

/** Tooltip text for a jam or an incident feature (map hover). */
export function trafficLabel(p: Record<string, unknown>): string {
  const street = roadName(p.street);
  if (typeof p.kind === 'string') {
    const sub = typeof p.subtype === 'string' && p.subtype ? i18n.t(`traffic.subtype.${p.subtype}`, { defaultValue: '' }) : '';
    return [i18n.t(`traffic.kind.${p.kind}`), sub, street].filter(Boolean).join(' · ');
  }
  const level = Number(p.level);
  const parts = [i18n.t(`traffic.level.${level >= 5 ? 5 : level >= 4 ? 4 : level >= 3 ? 3 : 2}`)];
  if (level < 5 && Number.isFinite(Number(p.speed)) && p.speed !== null) parts.push(`${Math.round(Number(p.speed))} km/h`);
  const delay = Number(p.delay);
  if (p.delay !== null && p.delay !== undefined && delay > 0) parts.push(i18n.t('traffic.delay', { min: Math.max(1, Math.round(delay / 60)) }));
  if (street) parts.push(street);
  return parts.join(' · ');
}

/** Live traffic: status (time, counts) and the colour key, folded behind the title. The layer stays on. */
export function TrafficLegend({ query }: { query: UseQueryResult<TrafficResponse> }) {
  const { t, lang } = useI18n();
  const mobile = useMobile();
  const open = useAppStore((s) => s.trafficLegendOpen);
  const set = useAppStore((s) => s.set);
  const d = query.data;
  const time = d ? new Date(d.updatedAt).toLocaleTimeString(lang === 'cs' ? 'cs-CZ' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  const hidden = d ? d.skipped.local + d.skipped.noDelay + d.skipped.offRoad : 0;
  const levels: Array<[number, string]> = [[2, TRAFFIC_LEVEL_COLORS[0][1]], ...TRAFFIC_LEVEL_COLORS.slice(1)];
  return (
    <Paper elevation={3} data-testid="traffic-legend" sx={{ maxWidth: 300 }}>
      <ButtonBase
        onClick={() => set({ trafficLegendOpen: !open })}
        aria-expanded={open}
        aria-controls="traffic-legend-body"
        data-testid="traffic-legend-toggle"
        sx={{ width: '100%', minHeight: { xs: 44, md: 36 }, px: 1.25, gap: 1, justifyContent: 'space-between', textAlign: 'left', '&:hover': { bgcolor: 'action.hover' }, '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 } }}
      >
        <Typography variant="caption" component="span" sx={{ fontWeight: 600 }}>
          {t('traffic.title')}
        </Typography>
        {open ? <ExpandMoreIcon fontSize="small" /> : <ExpandLessIcon fontSize="small" />}
      </ButtonBase>
      <Box id="traffic-legend-body" hidden={!open} sx={{ px: 1.25, pb: 0.75 }}>
      {query.isPending && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <CircularProgress size={12} />
          <Typography variant="caption">{t('traffic.loading')}</Typography>
        </Box>
      )}
      {query.isError && !d && (
        <Typography variant="caption" color="error" component="div">
          {t('traffic.error')}
        </Typography>
      )}
      {d && (
        <>
          <Typography variant="caption" component="div" data-testid="traffic-status">
            {d.jams.length || d.incidents.length
              ? t('traffic.status', { time, jams: t('traffic.jams', { count: d.jams.length }), incidents: t('traffic.incidents', { count: d.incidents.length }) })
              : t('traffic.statusNone', { time })}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1.25, rowGap: 0.25, mt: 0.5 }} aria-hidden="true">
            {levels.map(([l, c]) => (
              <Box key={l} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <Box sx={{ width: 16, height: 9, borderRadius: 5, bgcolor: c, opacity: 0.55, filter: 'blur(0.8px)' }} />
                <Typography variant="caption">
                  {t(`traffic.level.${l}`)}
                </Typography>
              </Box>
            ))}
            {(Object.keys(TRAFFIC_KIND_COLORS) as Array<keyof typeof TRAFFIC_KIND_COLORS>).map((k) => (
              <Box key={k} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: TRAFFIC_KIND_COLORS[k], border: '1.5px solid #fff', boxShadow: '0 0 0 1px rgba(0,0,0,0.25)' }} />
                <Typography variant="caption">
                  {t(`traffic.kind.${k}`)}
                </Typography>
              </Box>
            ))}
          </Box>
          {hidden > 0 && !mobile && (
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.25 }}>
              {t('traffic.hidden', { count: hidden })}
            </Typography>
          )}
        </>
      )}
      </Box>
    </Paper>
  );
}
