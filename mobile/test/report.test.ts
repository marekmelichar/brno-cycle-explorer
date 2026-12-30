import { describe, expect, it } from 'vitest';
import { metres, parseLog, report, type Entry } from '../src/report';

const fix = (s: number, late = 0): Entry => ({ t: (s + late) * 1000, e: 'fix', at: s * 1000, accuracy: 5, speed: 5, step: 10 });
const start: Entry = { t: 0, e: 'start', device: 'x', battery: 0.9, saving: false, optimized: true };
const every2 = (from: number, to: number) => Array.from({ length: (to - from) / 2 + 1 }, (_, i) => fix(from + i * 2));

describe('report of the trial ride', () => {
  it('a ride without holes, half of it with the display off', () => {
    const r = report([start, ...every2(4, 60), { t: 60_000, e: 'app', state: 'background' }, { t: 60_500, e: 'say', n: 1 }, { t: 62_000, e: 'said', n: 1 }, ...every2(62, 120), { t: 120_000, e: 'stop', battery: 0.85 }], 999_000);
    expect(r).toMatchObject({ elapsed: 120_000, hidden: 60_000, fixes: 59, firstFix: 4000, gaps: [], asked: 1, said: 1, battery: { from: 0.9, to: 0.85 }, restarts: 0 });
  });
  it('finds holes and tells whether the display was off', () => {
    const r = report([start, ...every2(0, 20), ...every2(50, 60), { t: 60_000, e: 'app', state: 'background' }, ...every2(100, 110), { t: 110_000, e: 'app', state: 'active' }, { t: 112_000, e: 'stop', battery: 0.8 }], 0);
    expect(r.gaps).toEqual([{ from: 20_000, ms: 30_000, hidden: false }, { from: 60_000, ms: 40_000, hidden: true }]);
    expect(r.longestGap).toBe(40_000);
  });
  it('positions that only came late are not a hole; positions that stopped coming are', () => {
    const late = report([start, fix(0), ...[2, 4, 6, 8, 10, 12, 14, 16, 18].map((s) => fix(s, 30 - s)), fix(20)], 21_000);
    expect(late.gaps).toEqual([]);
    expect(late.longestDelay).toBe(28_000);
    expect(report([start, ...every2(0, 10)], 100_000).longestGap).toBe(90_000);
  });
  it('an old position from before the start says nothing about the ride', () => {
    const t0 = 1_000_000;
    const at = (s: number, measured = s): Entry => ({ t: t0 + s * 1000, e: 'fix', at: t0 + measured * 1000, accuracy: 5, speed: 0, step: 0 });
    const r = report([{ ...start, t: t0 }, at(1, -292), at(3), at(5)], t0 + 6000);
    expect(r).toMatchObject({ fixes: 2, firstFix: 3000, gaps: [], longestDelay: 0 });
  });
  it('reads a file cut off in the middle of a line', () => {
    expect(parseLog(`${JSON.stringify(start)}\n${JSON.stringify(fix(2))}\n{"t":4000,"e":"fi`)).toHaveLength(2);
  });
  it('nothing recorded, and a distance', () => {
    expect(report([], 5).fixes).toBe(0);
    expect(metres([16.6, 49.2], [16.6, 49.201])).toBeCloseTo(111.2, 0);
  });
});
