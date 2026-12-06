import type { LngLat } from '@bce/shared';
import { haversine, interpolate } from './distance';

/**
 * Gradient classes in the direction of travel (%, upper bound exclusive). Descents are cool, climbs
 * warm; the colour only says how hard the riding is, so the scale is not symmetric.
 */
export interface SlopeClass {
  id: string;
  /** Lower bound (inclusive) in %, -Infinity for the first class. */
  min: number;
  color: string;
}

export const SLOPE_CLASSES: SlopeClass[] = [
  { id: 'steep_down', min: -Infinity, color: '#1d4ed8' },
  { id: 'down', min: -6, color: '#60a5fa' },
  { id: 'flat', min: -2, color: '#22c55e' },
  { id: 'gentle', min: 2, color: '#facc15' },
  { id: 'moderate', min: 5, color: '#f97316' },
  { id: 'steep', min: 8, color: '#dc2626' },
  { id: 'very_steep', min: 12, color: '#7f1d1d' },
];

export function slopeClass(gradePct: number): SlopeClass {
  let c = SLOPE_CLASSES[0];
  for (const k of SLOPE_CLASSES) if (gradePct >= k.min) c = k;
  return c;
}

export interface SlopeOptions {
  /** Max spacing of samples along the line (m). */
  step: number;
  /** Gradient is measured over ± this distance (m): long enough to ignore DEM noise, short enough for real ramps. */
  halfWindow: number;
  /** Runs shorter than this (m) take the class of the previous run, so the line does not flicker. */
  minRun: number;
}

export const DEFAULT_SLOPE_OPTIONS: SlopeOptions = { step: 20, halfWindow: 40, minRun: 40 };

export interface SlopeRun {
  coordinates: LngLat[];
  classId: string;
  color: string;
  /** Mean gradient of the run (%), length (m). */
  grade: number;
  length: number;
}

interface Sample {
  p: LngLat;
  d: number;
  e: number | null;
}

/** Original vertices plus inserted points so that no gap is longer than `step`. */
export function resample(line: LngLat[], step: number): Array<{ p: LngLat; d: number }> {
  const out: Array<{ p: LngLat; d: number }> = [];
  let d = 0;
  for (let i = 0; i < line.length; i++) {
    if (i === 0) {
      out.push({ p: line[0], d: 0 });
      continue;
    }
    const a = line[i - 1];
    const b = line[i];
    const len = haversine(a, b);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 1; k <= n; k++) out.push({ p: k === n ? b : interpolate(a, b, k / n), d: d + (len * k) / n });
    d += len;
  }
  return out;
}

/** Fills gaps (null) by linear interpolation along the distance; null when no elevation at all. */
function fillGaps(s: Sample[]): number[] | null {
  const known = s.map((x, i) => (x.e === null ? -1 : i)).filter((i) => i >= 0);
  if (!known.length) return null;
  const e = new Array<number>(s.length);
  for (let i = 0, k = 0; i < s.length; i++) {
    while (k < known.length - 1 && known[k + 1] <= i) k++;
    const a = known[k];
    const b = known[Math.min(k + 1, known.length - 1)];
    if (i <= known[0]) e[i] = s[known[0]].e!;
    else if (i >= known[known.length - 1]) e[i] = s[known[known.length - 1]].e!;
    else if (a === b) e[i] = s[a].e!;
    else e[i] = s[a].e! + ((s[b].e! - s[a].e!) * (s[i].d - s[a].d)) / (s[b].d - s[a].d);
  }
  return e;
}

/**
 * Splits each line into runs of one gradient class (direction of travel = coordinate order).
 * `elevationAt` returns metres above sea level or null where unknown.
 */
export function slopeRuns(lines: LngLat[][], elevationAt: (p: LngLat) => number | null, opts: Partial<SlopeOptions> = {}): SlopeRun[] {
  const o = { ...DEFAULT_SLOPE_OPTIONS, ...opts };
  const runs: SlopeRun[] = [];
  for (const line of lines) {
    if (line.length < 2) continue;
    const s: Sample[] = resample(line, o.step).map((x) => ({ ...x, e: elevationAt(x.p) }));
    const e = fillGaps(s);
    if (!e) continue;
    // gradient of each sub-segment i→i+1, measured over the window around its midpoint
    const n = s.length;
    const grades: number[] = [];
    let lo = 0;
    let hi = 0;
    for (let i = 0; i < n - 1; i++) {
      const mid = (s[i].d + s[i + 1].d) / 2;
      while (lo < n - 1 && s[lo].d < mid - o.halfWindow) lo++;
      while (hi < n - 1 && s[hi + 1].d <= mid + o.halfWindow) hi++;
      const a = Math.min(lo, i);
      const b = Math.max(hi, i + 1);
      const dd = s[b].d - s[a].d;
      grades.push(dd > 0 ? ((e[b] - e[a]) / dd) * 100 : 0);
    }
    // group into runs, then absorb runs shorter than minRun into the previous one
    type Raw = { from: number; to: number; cls: SlopeClass };
    const raw: Raw[] = [];
    for (let i = 0; i < grades.length; i++) {
      const cls = slopeClass(grades[i]);
      const last = raw[raw.length - 1];
      if (last && last.cls.id === cls.id) last.to = i + 1;
      else raw.push({ from: i, to: i + 1, cls });
    }
    const merged: Raw[] = [];
    for (const r of raw) {
      const last = merged[merged.length - 1];
      const len = s[r.to].d - s[r.from].d;
      if (last && (len < o.minRun || last.cls.id === r.cls.id)) last.to = r.to;
      else merged.push({ ...r });
    }
    // a short first run joins the next one
    if (merged.length > 1 && s[merged[0].to].d - s[merged[0].from].d < o.minRun) {
      merged[1].from = merged[0].from;
      merged.shift();
    }
    for (const r of merged) {
      const length = s[r.to].d - s[r.from].d;
      runs.push({
        coordinates: s.slice(r.from, r.to + 1).map((x) => x.p),
        classId: r.cls.id,
        color: r.cls.color,
        grade: length > 0 ? ((e[r.to] - e[r.from]) / length) * 100 : 0,
        length,
      });
    }
  }
  return runs;
}
