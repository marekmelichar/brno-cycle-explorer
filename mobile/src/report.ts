/**
 * One line of the log. `t` = milliseconds when it was written.
 * Positions are never stored, only how far the next one was: the file can be sent without telling where one rides.
 */
export type Entry =
  | { t: number; e: 'start'; device: string; battery: number; saving: boolean; optimized: boolean }
  /** The app was started again by the system in the middle of the recording. */
  | { t: number; e: 'restart' }
  /** `at` = when the position was measured; it may be delivered later. */
  | { t: number; e: 'fix'; at: number; accuracy: number | null; speed: number | null; step: number | null }
  | { t: number; e: 'app'; state: string }
  | { t: number; e: 'say' | 'said'; n: number }
  | { t: number; e: 'sayFailed'; n: number; error: string }
  | { t: number; e: 'battery'; battery: number }
  | { t: number; e: 'error'; error: string }
  | { t: number; e: 'stop'; battery: number };

/** Positions are asked for every 2 seconds; a longer silence than this is a hole in the ride. */
export const GAP_MS = 15_000;

export interface Report {
  elapsed: number;
  /** Time with the display off or another app on top. */
  hidden: number;
  fixes: number;
  /** Waiting for the first position; null when none came. */
  firstFix: number | null;
  gaps: Array<{ from: number; ms: number; hidden: boolean }>;
  longestGap: number;
  /** The longest time from measuring a position to getting it. */
  longestDelay: number;
  distance: number;
  asked: number;
  said: number;
  battery: { from: number; to: number } | null;
  restarts: number;
  errors: string[];
}

export function report(log: Entry[], now: number): Report {
  const out: Report = { elapsed: 0, hidden: 0, fixes: 0, firstFix: null, gaps: [], longestGap: 0, longestDelay: 0, distance: 0, asked: 0, said: 0, battery: null, restarts: 0, errors: [] };
  if (!log.length) return out;
  const start = log[0].t;
  const last = log[log.length - 1];
  const end = last.e === 'stop' ? last.t : Math.max(now, last.t);
  out.elapsed = end - start;

  const hiddenFrom: Array<[number, number]> = [];
  let since: number | null = null;
  let prev: number | null = null;
  const at: number[] = [];
  for (const x of log) {
    if (x.e === 'app') {
      if (x.state === 'active') {
        if (since !== null) hiddenFrom.push([since, x.t]);
        since = null;
      } else if (x.state === 'background') since ??= x.t;
    } else if (x.e === 'fix') {
      if (x.at < start) continue; // the last known place from before the ride, sent by Android first
      at.push(x.at);
      out.longestDelay = Math.max(out.longestDelay, x.t - x.at);
      out.distance += x.step ?? 0;
    } else if (x.e === 'say') out.asked++;
    else if (x.e === 'said') out.said++;
    else if (x.e === 'restart') out.restarts++;
    else if (x.e === 'error' || x.e === 'sayFailed') out.errors.push(x.error);
    if ('battery' in x) out.battery = { from: out.battery?.from ?? x.battery, to: x.battery };
  }
  if (since !== null) hiddenFrom.push([since, end]);
  out.hidden = hiddenFrom.reduce((a, [f, t]) => a + t - f, 0);

  // a late delivery may bring them out of order
  at.sort((a, b) => a - b);
  out.fixes = at.length;
  if (at.length) out.firstFix = Math.max(0, at[0] - start);
  for (const t of at.length ? [...at, end] : []) {
    if (prev !== null && t - prev > GAP_MS) {
      const [f, ms] = [prev, t - prev];
      out.gaps.push({ from: f - start, ms, hidden: hiddenFrom.some(([a, b]) => a < f + ms && b > f) });
      out.longestGap = Math.max(out.longestGap, ms);
    }
    prev = t;
  }
  return out;
}

/** The stored file; a line cut off by a killed app is left out. */
export function parseLog(text: string): Entry[] {
  return text.split('\n').flatMap((line) => {
    try {
      const x = JSON.parse(line) as Entry | null;
      return x && typeof x.t === 'number' ? [x] : [];
    } catch {
      return [];
    }
  });
}

const RAD = Math.PI / 180;
export function metres(a: [number, number], b: [number, number]): number {
  const h = Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}
