import { describe, expect, it } from 'vitest';
import type { InfraCategory, LngLat } from '@bce/shared';
import { exposureClass, exposureLengths, exposureRuns, lineLength, type RouteSection } from '../src';

const way = (highway: string, extra = {}) => ({ highway, ...extra });

describe('exposure to cars', () => {
  it('trusts the city record first', () => {
    expect(exposureClass('shared_path', way('primary'))).toBe('car_free');
    expect(exposureClass('no_motor_traffic', null)).toBe('car_free');
    expect(exposureClass('reserved_lane', way('residential'))).toBe('lane');
  });
  it('mixed-traffic measures depend on the street', () => {
    expect(exposureClass('contraflow', null)).toBe('calm');
    expect(exposureClass('contraflow', way('tertiary'))).toBe('road');
    expect(exposureClass('pictogram', null)).toBe('road');
    expect(exposureClass('pictogram', way('residential'))).toBe('calm');
  });
  it('judges the rest by OSM and never guesses', () => {
    expect(exposureClass(null, way('footway'))).toBe('car_free');
    expect(exposureClass(null, way('living_street'))).toBe('calm');
    expect(exposureClass(null, way('secondary'))).toBe('road');
    expect(exposureClass(null, way('secondary', { cycleway: 'lane' }))).toBe('lane');
    // a lane on one side counts only for the direction it serves
    expect(exposureClass(null, way('secondary', { 'cycleway:right': 'lane' }))).toBe('lane');
    expect(exposureClass(null, way('secondary', { 'cycleway:right': 'lane', reversedirection: 'yes' }))).toBe('road');
    expect(exposureClass(null, way('something'))).toBe('unknown');
    expect(exposureClass(null, null)).toBe('unknown');
  });
});

describe('exposureRuns', () => {
  const a: LngLat[] = [[16.6, 49.2], [16.61, 49.2]];
  const b: LngLat[] = [[16.61, 49.2], [16.615, 49.2], [16.62, 49.2]];
  const la = lineLength(a);
  const lb = lineLength(b);
  const section = (id: number, category: InfraCategory | null, coordinates: LngLat[], startDistance: number) =>
    ({ id, category, coordinates, startDistance, length: lineLength(coordinates) }) as RouteSection;
  const sections = [section(0, 'shared_path', a, 0), section(1, null, b, la)];

  it('cuts sections where the OSM way changes and keeps the length', () => {
    const scale = 1.01;
    const cut = la + lb * 0.25;
    const osm = [
      { from: 0, to: cut * scale, tags: way('residential') },
      { from: cut * scale, to: (la + lb) * scale, tags: way('secondary') },
    ];
    const runs = exposureRuns(sections, osm, scale);
    expect(runs.map((r) => [r.sectionId, r.cls])).toEqual([[0, 'car_free'], [1, 'calm'], [1, 'road']]);
    for (const r of runs) expect(lineLength(r.coordinates)).toBeCloseTo(r.length, 0);
    const len = exposureLengths(runs);
    expect(len.calm).toBeCloseTo(lb * 0.25, 1);
    expect(Object.values(len).reduce((x, y) => x + y)).toBeCloseTo(la + lb, 1);
  });

  it('leaves gaps in the tags unknown', () => {
    const osm = [{ from: la + 100, to: la + 200, tags: way('residential') }];
    expect(exposureRuns(sections, osm).map((r) => r.cls)).toEqual(['car_free', 'unknown', 'calm', 'unknown']);
    expect(exposureRuns(sections, null).map((r) => r.cls)).toEqual(['car_free', 'unknown']);
  });
});
