import { describe, expect, it } from 'vitest';
import { filterSpots, surfaces, urbanSpots } from '../src/features/map/urbanSpots';

describe('Urban Freeride', () => {
  it('keeps unique pins in Brno in MapLibre order with a source', () => {
    expect(new Set(urbanSpots.map(s => s.position.join(','))).size).toBe(urbanSpots.length);
    for (const spot of urbanSpots) {
      const [lon, lat] = spot.position;
      expect(lon).toBeGreaterThan(16.4);
      expect(lon).toBeLessThan(16.8);
      expect(lat).toBeGreaterThan(49.1);
      expect(lat).toBeLessThan(49.3);
      expect(new URL(spot.source).protocol).toBe('https:');
      if (spot.approximate) expect(spot.difficulty).toBeNull();
    }
  });

  it('keeps dirt and modular tracks out of asphalt rides', () => {
    expect(filterSpots('asphalt').map(s => s.name)).toEqual(['Vinohrady', 'Lesná', 'Bystrc – Pod Pekárnou']);
    expect(surfaces.flatMap(filterSpots)).toHaveLength(filterSpots('all').length);
    expect(filterSpots('wood').some(s => s.name === 'Obřany')).toBe(true);
  });
});
