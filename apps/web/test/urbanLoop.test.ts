import { describe, expect, it, vi } from 'vitest';
import type { LngLat, RouteCandidate } from '@bce/shared';
import { planHour, tours } from '../src/features/map/urbanLoop';
import { urbanSpots } from '../src/features/map/urbanSpots';

const home: LngLat = [16.64, 49.215];
const [a, b, c, d] = urbanSpots;
const candidate = (distance: number, duration = 0): RouteCandidate => ({
  id: 'a', variant: 'a', coordinates: [home, a.position, home], elevation: null, elevationInterval: null,
  distance, duration, provider: 'test',
});
const response = (...candidates: RouteCandidate[]) => ({ candidates, provider: 'test', attribution: '', warnings: [] });
const signal = new AbortController().signal;

describe('Urban hour', () => {
  it('orders a tour geographically and considers larger sets first', () => {
    const point = (lon: number, lat: number) => ({ ...a, position: [lon, lat] as LngLat });
    const far = point(16.65, 49.225);
    const options = tours(home, [far, point(16.65, 49.215), point(16.64, 49.225)]);
    expect(options[0].stops[1]).toBe(far);
    expect(options.map(t => t.stops.length)).toEqual([3, 2, 2, 2, 1, 1, 1]);
    expect(tours(home, [a, b, c, d])).toHaveLength(15);
  });

  it('ignores duplicates and approximate pins', () => {
    expect(tours(home, [a, a, urbanSpots.find(s => s.approximate)!])).toHaveLength(1);
  });

  it('uses the slower estimate and reserves five minutes', async () => {
    const plan = await planHour(home, [a, b], async () => response(candidate(8000, 2700)), signal);
    expect(plan?.pauses).toEqual([5, 5]);
    expect(plan?.riding).toBe(45);
  });

  it('keeps a feasible alternative and allocates every remaining minute', async () => {
    const plan = await planHour(home, [a, b], async () => response(candidate(22000), candidate(8000)), signal);
    expect(plan?.pauses).toEqual([13, 12]);
    expect(plan?.route.distance).toBe(8000);
  });

  it('tries fewer stops on overrun without moving home', async () => {
    const route = vi.fn(async (points: LngLat[]) => response(candidate(points.length === 3 ? 15000 : 8000)));
    const plan = await planHour(home, [a, b], route, signal);
    expect(plan?.stops).toHaveLength(1);
    expect(route.mock.calls.every(([pts]) => pts[0] === home)).toBe(true);
  });

  it('rejects open, empty and over-budget routes', async () => {
    const open = { ...candidate(100), coordinates: [home, a.position] };
    expect(await planHour(home, [a], async () => response(open, candidate(0), candidate(14000)), signal)).toBeNull();
  });

  it('does not send further requests after cancellation', async () => {
    const controller = new AbortController();
    const route = vi.fn(async () => { controller.abort(); return response(); });
    await expect(planHour(home, [a, b], route, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(route).toHaveBeenCalledTimes(1);
  });
});
