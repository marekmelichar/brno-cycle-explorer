import { Box } from '@mui/material';
import { EXPOSURE_CLASSES, type ExposureClass } from '@bce/geo';
import { useI18n } from '../i18n';
import { fmtDistance } from '../services/format';

type Lengths = Record<ExposureClass, number>;
/** Shorter stretches (crossing a road) would only be slivers in the bar and noise in the key. */
const MIN_M = 20;
const present = (lengths: Lengths) => EXPOSURE_CLASSES.filter((c) => lengths[c.id] >= MIN_M);
const HATCH = 'repeating-linear-gradient(115deg, transparent 0 4px, rgba(255,255,255,0.45) 4px 6px)';

/** How much of the way leads off the traffic, in lanes, by quiet streets and on roads; the colours are those of the line on the map. */
export function ExposureBar({ lengths }: { lengths: Lengths }) {
  return (
    <Box component="span" aria-hidden="true" data-testid="exposure-bar" sx={{ display: 'flex', gap: '2px', height: 10, flex: 1, minWidth: 0 }}>
      {present(lengths).map((c) => (
        <Box key={c.id} component="span" sx={{ flex: `${lengths[c.id]} 0 4px`, bgcolor: c.color, backgroundImage: c.id === 'unknown' ? HATCH : undefined }} />
      ))}
    </Box>
  );
}

/** Names and lengths of the colours in the bar and on the map. */
export function ExposureKey({ lengths }: { lengths: Lengths }) {
  const { t } = useI18n();
  return (
    <Box component="ul" data-testid="exposure-key" sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.25, m: 0, px: 2, py: 1, listStyle: 'none', borderTop: '1px solid', borderColor: 'divider', fontSize: 15 }}>
      {present(lengths).map((c) => (
        <Box key={c.id} component="li" sx={{ display: 'flex', alignItems: 'center', gap: 0.75, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
          <Box component="span" aria-hidden="true" sx={{ width: 14, height: 10, flexShrink: 0, bgcolor: c.color, backgroundImage: c.id === 'unknown' ? HATCH : undefined }} />
          {t(`cars.class.${c.id}`)} {fmtDistance(lengths[c.id])}
        </Box>
      ))}
    </Box>
  );
}
