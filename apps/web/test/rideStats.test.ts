import { describe, expect, it } from 'vitest';
import { carsTotal, rideStats } from '../src/services/rideStats';

const ride = (y: number, m: number, d: number, distance: number, h = 12) => ({ startedAt: new Date(y, m - 1, d, h).toISOString(), distance });

describe('overview of rides', () => {
  const now = new Date(2026, 11, 29, 18); // a Tuesday
  it('counts the week from Monday, the month and the year', () => {
    const s = rideStats([ride(2026, 12, 28, 1000, 0), ride(2026, 12, 27, 2000, 23), ride(2026, 11, 30, 4000), ride(2025, 12, 31, 8000)], now);
    expect(s.week).toEqual({ distance: 1000, count: 1 });
    expect(s.month).toEqual({ distance: 3000, count: 2 });
    expect(s.year).toEqual({ distance: 7000, count: 3 });
    expect(s.longest?.distance).toBe(8000);
  });
  it('on Sunday the week is still the one from Monday, also over the new year', () => {
    expect(rideStats([ride(2026, 12, 28, 1000)], new Date(2027, 0, 3, 9))).toMatchObject({ week: { count: 1 }, month: { count: 0 }, year: { count: 0 } });
  });
  it('sums the ways by cars; a ride from before that is unknown', () => {
    const cars = { car_free: 700, lane: 0, calm: 100, road: 200, unknown: 0 };
    expect(carsTotal([{ distance: 1000, cars }, { distance: 1000, cars }, { distance: 500 }])).toEqual({ car_free: 1400, lane: 0, calm: 200, road: 400, unknown: 500 });
    expect(carsTotal([{ distance: 500 }])).toBeNull();
  });
  it('no rides', () => {
    expect(rideStats([], now)).toMatchObject({ week: { distance: 0, count: 0 }, longest: null });
  });
});
