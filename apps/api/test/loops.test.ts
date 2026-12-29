import { describe, expect, it } from 'vitest';
import type { LngLat, RouteCandidate } from '@bce/shared';
import { destination, haversine, loopRadius } from '@bce/geo';
import { isLoopRequest, planLoops } from '../src/adapters/routing/loops';
import { RoutingError, type RoutingProvider } from '../src/adapters/routing/types';

const START: LngLat = [16.6428, 49.2104];
const base = { waypoints: [START], rideType: 'ebike' as const, preference: 'max_paths' as const, roundTrip: true, targetDistance: 20000 };

/** Fake engine: routed length = polygon length × factor; optionally fails in some directions. */
function fakeEngine(factor: number, failIf?: (pts: LngLat[]) => boolean) {
  const calls: LngLat[][] = [];
  const engine: RoutingProvider = {
    id: 'fake',
    available: true,
    description: 'fake',
    attribution: 'fake',
    route: async () => ({ provider: 'fake', attribution: '', candidates: [], warnings: [] }),
    routeOnce: async (pts) => {
      calls.push(pts);
      if (failIf?.(pts)) throw new RoutingError('no track found', 422);
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += haversine(pts[i - 1], pts[i]);
      return { id: 'x', variant: 'v', coordinates: pts, elevation: null, elevationInterval: null, distance: len * factor, duration: 1, provider: 'fake' } as RouteCandidate;
    },
  };
  return { engine, calls };
}

describe('loop planner', () => {
  it('plans four closed loops near the target, resizing once when needed', async () => {
    const { engine, calls } = fakeEngine(1.6); // roads much longer than the ring → needs a resize
    const r = await planLoops(engine, base);
    expect(r.candidates.map((c) => c.variantCode)).toEqual(['loop.n', 'loop.e', 'loop.s', 'loop.w']);
    for (const c of r.candidates) {
      expect(Math.abs(c.distance / 20000 - 1)).toBeLessThanOrEqual(0.1);
      expect(c.coordinates[0]).toEqual(START);
      expect(c.coordinates.at(-1)).toEqual(START);
      expect(c.targetDistance).toBe(20000);
    }
    expect(calls.length).toBe(8); // 2 attempts per direction
  });

  it('accepts a loop on the first try when it is already within 10 %', async () => {
    const { engine, calls } = fakeEngine(1.3 * (2 * Math.PI) / (4 * Math.SQRT2)); // ≈ exact target
    await planLoops(engine, base);
    expect(calls.length).toBe(4);
  });

  it('asks our own server for all directions at once, a public one for one at a time', async () => {
    for (const parallel of [true, false]) {
      const { engine } = fakeEngine(1.6);
      let running = 0;
      let most = 0;
      const once = engine.routeOnce!;
      const r = await planLoops({ ...engine, parallel, routeOnce: async (p, q) => {
        most = Math.max(most, ++running);
        await new Promise((done) => setTimeout(done, 2));
        running--;
        return once(p, q);
      } }, base);
      expect(most).toBe(parallel ? 4 : 1);
      expect(r.candidates.map((c) => c.variantCode)).toEqual(['loop.n', 'loop.e', 'loop.s', 'loop.w']);
    }
  });

  it('turns a direction whose helper point cannot be reached instead of giving it up', async () => {
    const unreachable = destination(START, 90, 2 * loopRadius(20000)); // the far point of the eastern ring
    const { engine, calls } = fakeEngine(1.5, (pts) => pts.some((p) => haversine(p, unreachable) < 400));
    const r = await planLoops({ ...engine, parallel: true }, base);
    expect(r.warnings).toEqual([]);
    expect(r.candidates.map((c) => c.variantCode)).toContain('loop.e');
    expect(calls.length).toBeGreaterThan(4);
  });

  it('keeps resizing on our own server until the length fits, a few times at most', async () => {
    // roads get relatively shorter on a bigger ring, so one correction is not enough
    const { engine, calls } = fakeEngine(1);
    const once = engine.routeOnce!;
    const curved: RoutingProvider = { ...engine, routeOnce: async (p, q) => {
      const c = await once(p, q);
      return { ...c, distance: 20000 * (c.distance / 26000) ** 0.45 * 0.8 };
    } };
    const off = async (parallel: boolean) => Math.max(...(await planLoops({ ...curved, parallel }, base)).candidates.map((c) => Math.abs(c.distance / 20000 - 1)));
    expect(await off(true)).toBeLessThanOrEqual(0.1);
    expect(calls.length).toBeLessThanOrEqual(20);
  });

  it('does not repeat a request when the server is down', async () => {
    const { engine, calls } = fakeEngine(1.3);
    const down: RoutingProvider = { ...engine, routeOnce: async (p) => { calls.push(p); throw new RoutingError('down', 502); } };
    await expect(planLoops(down, base)).rejects.toMatchObject({ statusCode: 502 });
    expect(calls.length).toBe(4);
  });

  it('stops asking when nobody waits for the loops any more', async () => {
    const { engine, calls } = fakeEngine(1.3);
    const gone = new AbortController();
    const seen: string[] = [];
    await planLoops(engine, base, { signal: gone.signal, onCandidate: (c) => { seen.push(c.id); gone.abort(); } });
    expect(seen).toEqual(['loop-n']);
    expect(calls.length).toBeLessThanOrEqual(2);
  });

  it('skips directions that fail and reports them', async () => {
    const { engine } = fakeEngine(1.3, (pts) => pts[2][1] < START[1] - 0.01); // fails heading south
    const r = await planLoops(engine, base);
    expect(r.candidates.map((c) => c.variantCode)).not.toContain('loop.s');
    expect(r.warnings.length).toBe(1);
  });

  it('reports the engine error when every direction fails, and validates the length', async () => {
    const { engine } = fakeEngine(1.3, () => true);
    await expect(planLoops(engine, base)).rejects.toMatchObject({ statusCode: 422 });
    await expect(planLoops(fakeEngine(1.3).engine, { ...base, targetDistance: 500 })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('only single-start round trips with a length are loop requests', () => {
    expect(isLoopRequest(base)).toBe(true);
    expect(isLoopRequest({ ...base, roundTrip: false })).toBe(false);
    expect(isLoopRequest({ ...base, targetDistance: undefined })).toBe(false);
    expect(isLoopRequest({ ...base, waypoints: [START, [16.6, 49.19]] })).toBe(false);
  });

  describe('through chosen places', () => {
    const near = destination(START, 45, 2500);
    const far = destination(START, 200, 3000);

    it('every loop passes all places and keeps the length', async () => {
      const { engine, calls } = fakeEngine(1.6);
      const r = await planLoops(engine, { ...base, via: [near, far] });
      expect(r.candidates.map((c) => c.variantCode)).toEqual(['loop.n', 'loop.e', 'loop.s', 'loop.w']);
      for (const c of r.candidates) {
        expect(c.coordinates).toEqual(expect.arrayContaining([near, far]));
        expect(c.coordinates[0]).toEqual(START);
        expect(c.coordinates.at(-1)).toEqual(START);
        expect(Math.abs(c.distance / 20000 - 1)).toBeLessThanOrEqual(0.1);
      }
      expect(calls.length).toBeLessThanOrEqual(12);
    });

    it('is one loop just through the places when they fill the length', async () => {
      const { engine, calls } = fakeEngine(1.3);
      const place = destination(START, 90, 12000);
      const seen: string[] = [];
      const r = await planLoops(engine, { ...base, via: [place] }, { onCandidate: (c) => seen.push(c.id) });
      expect(calls).toEqual([[START, place, START]]);
      expect(r.candidates).toHaveLength(1);
      expect(r.candidates[0]).toMatchObject({ id: 'loop-via', variantCode: 'loop.via', targetDistance: 20000 });
      expect(seen).toEqual(['loop-via']);
    });
  });
});
