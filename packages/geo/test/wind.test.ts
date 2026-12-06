import { describe, expect, it } from 'vitest';
import { windExposure } from '../src';

describe('wind exposure', () => {
  // 1 km north, then 1 km east (approx.)
  const route = [[[16.6, 49.2], [16.6, 49.209], [16.6138, 49.209]]] as [number, number][][];
  it('riding north into a north wind is headwind, the eastward leg is crosswind', () => {
    const w = windExposure(route, 0);
    expect(w.head).toBeGreaterThan(950);
    expect(w.cross).toBeGreaterThan(950);
    expect(w.tail).toBe(0);
  });
  it('a west wind pushes the eastward leg (tailwind), wraps around 360°', () => {
    const w = windExposure(route, 265);
    expect(w.tail).toBeGreaterThan(950);
    expect(w.head).toBe(0);
    expect(windExposure(route, 355).head).toBeGreaterThan(950);
  });
});
