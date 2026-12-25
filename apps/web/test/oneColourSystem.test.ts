import { describe, expect, it } from 'vitest';
import { CATEGORIES, CATEGORY_ORDER, ROUTE_GROUPS, ROUTE_GROUP_ORDER } from '@bce/shared';
import { EXPOSURE_CLASSES } from '@bce/geo';
import { chartFill } from '../src/components/ChartFills';

const exposure = Object.fromEntries(EXPOSURE_CLASSES.map((c) => [c.id, c.color]));

describe('one colour system for the map, the route and the charts', () => {
  it('the city network wears the colours of the route', () => {
    for (const c of ['separated_path', 'shared_path', 'no_motor_traffic'] as const) expect(CATEGORIES[c].color, c).toBe(exposure.car_free);
    for (const c of ['reserved_lane', 'protective_lane'] as const) expect(CATEGORIES[c].color, c).toBe(exposure.lane);
    for (const c of ['contraflow', 'pictogram'] as const) expect(CATEGORIES[c].color, c).toBe(exposure.calm);
  });

  it('categories of one colour still differ: on the map by the line, in charts by the fill', () => {
    const line = CATEGORY_ORDER.map((c) => JSON.stringify([CATEGORIES[c].color, CATEGORIES[c].width, CATEGORIES[c].dash]));
    expect(new Set(line).size).toBe(CATEGORY_ORDER.length);
    for (const dark of [true, false]) expect(new Set(CATEGORY_ORDER.map((c) => chartFill(c, dark))).size).toBe(CATEGORY_ORDER.length);
    expect(new Set(ROUTE_GROUP_ORDER.map((g) => `${ROUTE_GROUPS[g].color}${ROUTE_GROUPS[g].striped ?? ''}`)).size).toBe(ROUTE_GROUP_ORDER.length);
  });
});
