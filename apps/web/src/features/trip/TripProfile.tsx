import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { STEEP_GRADE, surfaceLabel } from '@bce/geo';
import type { Trip } from '../../hooks/useTrip';
import { tripPlaceAt } from '../../hooks/useTrip';
import { useI18n } from '../../i18n';
import { fmtDistance, fmtInt, fmtKm } from '../../services/format';
import { useAppStore } from '../../store/useAppStore';
import { FONT_HEAD } from '../../theme';

/** Yellow of the Czech cycle-route signs, always with a dark edge: readable on both sheets. */
export const PLATE = '#ffd21f';
export const PLATE_INK = '#14140f';

const AXIS = 20;
const niceStep = (range: number, count: number) => {
  const raw = range / count;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw)!;
};
const ticks = (from: number, to: number, step: number) => {
  const out: number[] = [];
  for (let v = Math.ceil(from / step) * step; v <= to; v += step) out.push(v);
  return out;
};
const signed = (g: number) => {
  const r = Math.round(g);
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r)} %`;
};

/** Elevation profile linked to the map: dragging along it moves the point on the route, and back. */
export function TripProfile({ trip, height }: { trip: Trip; height: number }) {
  const { t, lang } = useI18n();
  const at = useAppStore((s) => s.tripAt);
  const set = useAppStore((s) => s.set);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.floor(el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { points } = trip;
  const total = points[points.length - 1].d;
  const place = at === null ? null : tripPlaceAt(trip, at);
  const chart = useMemo(() => {
    const e = points.map((x) => x.e).filter((v): v is number => v !== null);
    if (!w || e.length < 2) return null;
    const lo = Math.min(...e);
    // at least 60 m of range, so a flat ride does not look like a mountain stage
    const range = Math.max(60, Math.max(...e) - lo) * 1.12;
    const x = (d: number) => (d / total) * w;
    const y = (v: number) => height - 4 - ((v - lo) / range) * (height - 8);
    const path = (list: typeof points) => list.filter((q) => q.e !== null).map((q, i) => `${i ? 'L' : 'M'}${x(q.d).toFixed(1)} ${y(q.e!).toFixed(1)}`).join('');
    const line = path(points);
    return {
      x,
      y,
      line,
      area: `${line}L${w} ${height}L0 ${height}Z`,
      steep: trip.steep.map((r) => path(points.filter((q) => q.d >= r.from && q.d <= r.to))).join(''),
      heights: ticks(lo + range * 0.06, lo + range * 0.94, niceStep(range, height / 45)),
      kms: ticks(1, total / 1000, niceStep(total / 1000, w / 80)).filter((k) => x(k * 1000) > 40 && x(k * 1000) < w - 52),
    };
  }, [points, total, w, height, trip.steep]);

  const steepLength = trip.steep.reduce((sum, r) => sum + r.to - r.from, 0);
  const surface = place?.surface && (place.surface.surface ? place.surface.surface.split(';').map((v) => surfaceLabel(v.trim(), lang)).join(', ') : null);
  const readout = place && [fmtKm(place.point.d), place.point.e !== null && t('trip.asl', { m: fmtInt(place.point.e) }), place.grade !== null && signed(place.grade)].filter((v): v is string => !!v);

  return (
    <Box data-testid="trip-profile">
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 2, height: 30, mb: 1, overflow: 'hidden', whiteSpace: 'nowrap', fontFamily: FONT_HEAD, fontWeight: 700, fontSize: { xs: 25, md: 28 }, lineHeight: 1 }} data-testid="trip-readout">
        {readout ? (
          <>
            {readout.map((v, i) => <span key={i}>{v}</span>)}
            {surface && <Box component="span" sx={{ fontWeight: 600, fontSize: '.76em', overflow: 'hidden', textOverflow: 'ellipsis' }}>{surface}</Box>}
          </>
        ) : (
          <Typography component="span" color="text.secondary" sx={{ fontSize: 15, alignSelf: 'center' }}>{chart || !w ? t('trip.dragHint') : t('trip.noHeights')}</Typography>
        )}
      </Box>
      <Box
        ref={box}
        sx={{ position: 'relative', height: height + AXIS, '&:has(input:focus-visible)': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: 4 } }}
      >
        {w > 0 && (
          <svg aria-hidden="true" width={w} height={height + AXIS} style={{ display: 'block', overflow: 'visible', fontFamily: FONT_HEAD, fontWeight: 600, fontSize: 15 }} fill="var(--bce-soft)">
            {chart && (
              <>
                <path d={chart.area} fill="var(--bce-tint)" />
                {chart.heights.map((v) => (
                  <g key={v}>
                    <path d={`M0 ${chart.y(v)}H${w}`} stroke="var(--bce-soft)" strokeOpacity={0.35} />
                    <text x={2} y={chart.y(v) - 3}>{v}</text>
                  </g>
                ))}
                <path d={chart.line} fill="none" stroke="var(--bce-red)" strokeWidth={3} strokeLinejoin="round" />
                {chart.steep && (
                  <>
                    <path d={chart.steep} fill="none" stroke={PLATE_INK} strokeWidth={8} strokeLinecap="round" />
                    <path d={chart.steep} fill="none" stroke={PLATE} strokeWidth={4.5} strokeLinecap="round" />
                  </>
                )}
                {chart.kms.map((k) => <text key={k} x={chart.x(k * 1000)} y={height + 16} textAnchor="middle">{k.toLocaleString(lang)}</text>)}
              </>
            )}
            <path d={`M0 ${height}H${w}`} stroke="var(--bce-ink)" strokeWidth={2} />
            <text x={0} y={height + 16}>0 km</text>
            <text x={w} y={height + 16} textAnchor="end">{fmtKm(total)}</text>
            {place && (
              <>
                <path d={`M${(place.point.d / total) * w} 0V${height}`} stroke="var(--bce-ink)" strokeWidth={1.5} />
                <circle cx={(place.point.d / total) * w} cy={chart && place.point.e !== null ? chart.y(place.point.e) : height} r={7} fill="var(--bce-paper)" stroke="var(--bce-ink)" strokeWidth={3} />
              </>
            )}
          </svg>
        )}
        <input
          type="range"
          min={0}
          max={points.length - 1}
          value={place?.index ?? 0}
          onChange={(e) => set({ tripAt: points[Number(e.target.value)].d })}
          aria-label={t('trip.placeOnRoute')}
          aria-valuetext={readout ? [...readout, surface].filter(Boolean).join(', ') : t('trip.start')}
          data-testid="trip-slider"
          // the thumb is 16 px wide: half of it sticks out, so its centre follows the pointer
          style={{ position: 'absolute', left: -8, top: 0, width: 'calc(100% + 16px)', height, margin: 0, opacity: 0, cursor: 'ew-resize', touchAction: 'pan-y' }}
        />
      </Box>
      {steepLength > 0 && (
        <Typography data-testid="trip-steep" sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.75, fontSize: 15 }}>
          <Box component="span" aria-hidden="true" sx={{ width: 22, height: 7, flexShrink: 0, bgcolor: PLATE, border: `1.5px solid ${PLATE_INK}` }} />
          {t('trip.steep', { pct: STEEP_GRADE, length: fmtDistance(steepLength) })}
        </Typography>
      )}
    </Box>
  );
}
