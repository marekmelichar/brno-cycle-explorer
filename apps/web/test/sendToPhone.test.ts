import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeSharedPlan, type LngLat } from '@bce/shared';

const mem = new Map<string, string>();
const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) };
vi.stubGlobal('localStorage', storage);
vi.stubGlobal('window', { localStorage: storage, location: { origin: 'https://example.org', pathname: '/' }, matchMedia: () => ({ matches: false }) });

const { currentPlanUrl } = await import('../src/hooks/usePlanSharing');
const { useAppStore } = await import('../src/store/useAppStore');

const plan = (names: string[]) =>
  useAppStore.getState().set({ waypoints: names.map((name, i) => ({ id: `w${i}`, name, autoName: false, position: [16.61234 + i / 100, 49.21234] as LngLat })), roundTrip: false, selectedCandidateId: 'b1-0' });
const read = (url: string) => decodeSharedPlan(new URL(url).search)!;

describe('link for the QR code', () => {
  beforeEach(() => mem.clear());
  it('carries the same plan as the shared link, with the chosen variant', () => {
    plan(['Domů', 'Práce']);
    expect(read(currentPlanUrl({ compact: true }))).toEqual(read(currentPlanUrl()));
    expect(read(currentPlanUrl({ compact: true }))).toMatchObject({ variant: 'b1-0', waypoints: [{ name: 'Domů' }, { name: 'Práce' }] });
  });
  it('shortens long names, then leaves them out, never the points', () => {
    const long = 'Křížová, Staré Brno, Brno-střed, Jihomoravský kraj';
    plan([long, long, long]);
    const short = currentPlanUrl({ compact: true });
    expect(short.length).toBeLessThanOrEqual(300);
    expect(read(short).waypoints.map((w) => w.name)).toEqual(['Křížová', 'Křížová', 'Křížová']);
    plan(Array(20).fill(long));
    const p = read(currentPlanUrl({ compact: true }));
    expect(p.waypoints).toHaveLength(20);
    expect(p.waypoints[19]).toEqual({ position: [16.80234, 49.21234], name: null });
  });
});
