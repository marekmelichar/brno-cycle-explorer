import { useMemo } from 'react';
import { Box } from '@mui/material';
import type { LngLat } from '@bce/shared';

const SIZE = 64;
const PAD = 6;

/** A small picture of the way, without a map under it. */
export function RideShape({ lines }: { lines: LngLat[][] }) {
  const path = useMemo(() => {
    const all = lines.flat();
    if (all.length < 2) return '';
    const k = Math.cos((all[0][1] * Math.PI) / 180); // a degree of longitude is shorter
    const [xs, ys] = [all.map((p) => p[0] * k), all.map((p) => p[1])];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const scale = (SIZE - 2 * PAD) / Math.max(x1 - x0, y1 - y0, 1e-6);
    const xy = (p: LngLat) => `${(SIZE / 2 + (p[0] * k - (x0 + x1) / 2) * scale).toFixed(1)} ${(SIZE / 2 - (p[1] - (y0 + y1) / 2) * scale).toFixed(1)}`;
    return lines.map((l) => l.map((p, i) => `${i ? 'L' : 'M'}${xy(p)}`).join('')).join('');
  }, [lines]);
  return (
    <Box component="svg" aria-hidden="true" viewBox={`0 0 ${SIZE} ${SIZE}`} sx={{ width: SIZE, height: SIZE, flexShrink: 0, bgcolor: 'var(--bce-tint)', borderRadius: '2px' }}>
      <path d={path} fill="none" stroke="var(--bce-red)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
    </Box>
  );
}
