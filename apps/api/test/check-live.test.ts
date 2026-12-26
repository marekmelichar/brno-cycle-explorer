import { describe, expect, it } from 'vitest';
import type { HealthResponse } from '@bce/shared';
import { healthProblems } from '../scripts/check-live';

const now = Date.parse('2026-12-26T12:00:00Z');
const ago = (hours: number) => new Date(now - hours * 3.6e6).toISOString();
const health = (over: Partial<HealthResponse> = {}): HealthResponse => ({
  status: 'ok',
  uptimeSeconds: 1,
  version: '1',
  dataset: { featureCount: 714, lastRefreshed: ago(30), lastError: null },
  routing: { provider: 'brouter', available: true },
  cycleTiles: { available: true, ready: true, dataDate: ago(8 * 24), sizeBytes: 1, lastChecked: ago(1), refreshing: false, lastError: null },
  memory: { rssMb: 1, heapUsedMb: 1, heapTotalMb: 1 },
  ...over,
});

describe('live check', () => {
  it('is quiet when everything works, also at the end of the week', () => {
    expect(healthProblems(health(), now)).toEqual([]);
  });

  it('reports old and missing data', () => {
    const h = health({ status: 'degraded', dataset: { featureCount: 0, lastRefreshed: null, lastError: 'x' } });
    h.cycleTiles = { ...h.cycleTiles, lastChecked: ago(7), dataDate: ago(11 * 24) };
    const p = healthProblems(h, now);
    expect(p).toHaveLength(4);
    expect(p[1]).toBe('city data: never');
    expect(p[2]).toContain('7 h old');
    expect(p[3]).toContain('264 h old');
  });

  it('does not ask for a cycling overlay that is turned off, but misses one that is not loaded', () => {
    const c = health().cycleTiles;
    expect(healthProblems(health({ cycleTiles: { ...c, available: false, ready: false, lastChecked: null, dataDate: null } }), now)).toEqual([]);
    expect(healthProblems(health({ cycleTiles: { ...c, ready: false } }), now)).toEqual(['cycling overlay is not loaded']);
  });
});
