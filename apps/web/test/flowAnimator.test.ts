import { describe, expect, it } from 'vitest';
import { FLOW_PERIOD, FLOW_PHASES, flowDashArray, flowPhaseDash } from '../src/features/map/flowAnimator';

describe('flow dash phases', () => {
  it('every phase has the same period (no jumps between frames)', () => {
    for (let i = 0; i < FLOW_PHASES; i++) {
      const d = flowPhaseDash(i);
      expect(d.reduce((a, b) => a + b, 0)).toBeCloseTo(FLOW_PERIOD, 9);
      expect(d.every((x) => x >= 0)).toBe(true);
    }
  });
  it('a growing offset moves the dash forward', () => {
    expect(flowDashArray(0)).toEqual([0, 0, 3, 4]);
    expect(flowDashArray(1)).toEqual([0, 1, 3, 3]); // dash now starts 1 unit further along
    expect(flowDashArray(5)).toEqual([1, 4, 2, 0]); // wrapped: dash split over the period boundary
    expect(flowDashArray(7)).toEqual(flowDashArray(0));
  });
});
