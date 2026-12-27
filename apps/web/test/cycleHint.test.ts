import { describe, expect, it } from 'vitest';
import { zoomHint } from '../src/features/map/CycleHint';

const none = { surface: false, poi: false, trails: false, spots: false };

describe('zoomHint', () => {
  it('says what needs a closer look and how close', () => {
    expect(zoomHint({ ...none, poi: true }, 11.8)).toEqual({ texts: ['cycle.zoomPoi'], zoom: 13 });
    // one zoom that shows everything
    expect(zoomHint({ ...none, surface: true, poi: true }, 9)).toEqual({ texts: ['cycle.zoomSurface', 'cycle.zoomPoi'], zoom: 13 });
    expect(zoomHint({ ...none, trails: true, spots: true }, 9.5)).toEqual({ texts: ['cycle.zoomSpots'], zoom: 10 });
  });
  it('is quiet when there is nothing to explain', () => {
    expect(zoomHint(none, 5)).toBeNull();
    expect(zoomHint({ surface: true, poi: true, trails: true, spots: true }, 13)).toBeNull();
  });
});
