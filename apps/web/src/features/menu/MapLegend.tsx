import type { ReactNode } from 'react';
import { Box, Chip, SvgIcon, Typography } from '@mui/material';
import { SURFACE_CLASSES } from '@bce/geo';
import { categoryLabel } from '@bce/shared';
import { LineSwatch } from '../../components/LineSwatch';
import { useAppConfig } from '../../hooks/data';
import { useI18n } from '../../i18n';
import { fmtDate } from '../../services/format';
import { legendParts } from '../../services/mapModes';
import { useAppStore } from '../../store/useAppStore';
import { resolveBasemap } from '../map/basemaps';
import { CYCLING, WAY_DASH } from '../map/cyclingStyle';
import { INFRA_MIN_ZOOM } from '../map/mapLayers';
import { CYCLE_COLORS, CYCLE_POI_TYPES, MTB_DASH, MTB_WIDTH, POI_ICONS, SPOT_TYPES, SURFACE_DASH, SURFACE_WIDTH, TRAIL_COLORS, TRAIL_DASH, TRAIL_LEVELS, TRAIL_WIDTH, softRoute } from '../map/cycleLayers';

/** Sample of a map line on the colour of the map, so light lines of the dark map stay visible. */
function Sample({ color, width, dash, opacity = 0.9, dark }: { color: string; width: number; dash?: [number, number] | null; opacity?: number; dark: boolean }) {
  return (
    <svg width={34} height={14} aria-hidden="true" style={{ flexShrink: 0, background: dark ? '#232726' : '#fbfbf8', borderRadius: 2 }}>
      <line x1={2} y1={7} x2={32} y2={7} stroke={color} strokeOpacity={opacity} strokeWidth={width} strokeDasharray={dash?.map((d) => d * width).join(' ')} />
    </svg>
  );
}

const Item = ({ sample, children }: { sample: ReactNode; children: ReactNode }) => (
  <Box component="li" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minHeight: 28, lineHeight: 1.2 }}>{sample}{children}</Box>
);

/** Types of stops: what the icons mean, and which of them to show. */
function Stops() {
  const { t } = useI18n();
  const types = useAppStore((s) => s.cyclePoiTypes);
  const set = useAppStore((s) => s.set);
  return (
    <Box role="group" aria-label={t('cycle.filter')} data-testid="cycle-poi-filter" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1 }}>
      {CYCLE_POI_TYPES.map((type) => {
        const on = types[type] !== false;
        return (
          <Chip
            key={type}
            icon={<SvgIcon><path d={POI_ICONS[type]} /></SvgIcon>}
            label={t(`cycle.poi.${type}`)}
            color={on ? 'primary' : 'default'}
            variant={on ? 'filled' : 'outlined'}
            aria-pressed={on}
            onClick={() => set({ cyclePoiTypes: { ...types, [type]: !on } })}
            data-testid={`cycle-poi-${type}`}
            sx={{ height: 40, borderRadius: '2px', fontSize: 15 }}
          />
        );
      })}
    </Box>
  );
}

/** What the lines on the map mean, only for what is switched on. `compact` = on the map: only to look at. */
export function MapLegend({ compact }: { compact?: boolean }) {
  const { t, lang } = useI18n();
  const { data: config } = useAppConfig();
  const state = useAppStore();
  const basemap = config ? resolveBasemap(config.basemaps, state.basemapId, config.defaultBasemap, state.night) : null;
  const dark = !!basemap?.dark;
  const colors = CYCLE_COLORS[dark ? 'dark' : 'light'];
  const { city, routes, surface, stops, spots, trails } = legendParts(state, !!config?.cycle.available && config.cycle.ready);
  // only our cycling sheet draws the ways and contours in these colours
  const sheet = basemap?.variant === 'cycling' ? CYCLING[dark ? 'night' : 'day'] : null;
  const osm = routes || surface || stops || spots || trails;
  if (!city.length && !osm) return <Typography color="text.secondary">{t('menu.nothingShown')}</Typography>;
  return (
    <Box data-testid={compact ? 'map-legend-compact' : 'map-legend'}>
      <Box component="ul" aria-label={t('menu.legend')} sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {city.map((c) => <Item key={c} sample={<LineSwatch category={c} width={34} />}>{categoryLabel(c, lang)}</Item>)}
        {routes && <Item sample={<Sample color={softRoute(dark)} width={7} opacity={1} dark={dark} />}>{t('cycle.legendRoute')}</Item>}
        {routes && <Item sample={<Sample color={colors.route} width={MTB_WIDTH * 1.2} dash={MTB_DASH} opacity={1} dark={dark} />}>{t('cycle.legendMtb')}</Item>}
        {sheet && !surface && <Item sample={<Sample color={sheet.path} width={2} opacity={1} dark={dark} />}>{t('menu.wayPaved')}</Item>}
        {sheet && !surface && <Item sample={<Sample color={sheet.path} width={2} dash={WAY_DASH} opacity={1} dark={dark} />}>{t('menu.wayUnpaved')}</Item>}
        {surface && SURFACE_CLASSES.map((c) => (
          <Item key={c} sample={<Sample color={colors[c]} width={SURFACE_WIDTH[c] * 1.4} dash={SURFACE_DASH[c]} dark={dark} />}>{t(`cycle.surfaceClass.${c}`)}</Item>
        ))}
        {trails && TRAIL_LEVELS.map((l) => (
          <Item key={l} sample={<Sample color={TRAIL_COLORS[dark ? 'dark' : 'light'][l]} width={TRAIL_WIDTH * 1.2} dash={TRAIL_DASH[l]} dark={dark} />}>{t(`cycle.trailLevel.${l}`)}</Item>
        ))}
        {spots && SPOT_TYPES.map((s) => (
          <Item key={s} sample={<SvgIcon sx={{ width: 34, fontSize: 22 }}><path d={POI_ICONS[s]} /></SvgIcon>}>{t(`cycle.poi.${s}`)}</Item>
        ))}
        {compact && stops && CYCLE_POI_TYPES.filter((s) => state.cyclePoiTypes[s] !== false).map((s) => (
          <Item key={s} sample={<SvgIcon sx={{ width: 34, fontSize: 20 }}><path d={POI_ICONS[s]} /></SvgIcon>}>{t(`cycle.poi.${s}`)}</Item>
        ))}
        {sheet && <Item sample={<Sample color={sheet.contourMajor} width={1.3} dark={dark} />}>{t('menu.contour')}</Item>}
      </Box>
      {city.some((c) => INFRA_MIN_ZOOM[c]) && <Typography variant="caption" color="text.secondary" component="p" data-testid="legend-zoom-note" sx={{ mt: 0.5 }}>{t('menu.zoomNote')}</Typography>}
      {!compact && stops && <Stops />}
      {!compact && config && osm && <Typography variant="caption" color="text.secondary" component="p" data-testid="cycle-data-date" sx={{ mt: 0.75 }}>{t('cycle.dataDate', { date: fmtDate(config.cycle.dataDate) })}</Typography>}
    </Box>
  );
}
