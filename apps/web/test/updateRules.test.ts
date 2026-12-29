import { describe, expect, it } from 'vitest';
import { lossOf, updateStep, type Work } from '../src/services/updateRules';

const empty: Work = { activeRoute: null, waypoints: [], plannerMode: 'auto', manualLine: [], gpx: null, urbanSelection: [] };
const calculated = { kind: 'calculated' as const };

describe('what a reload would cost', () => {
  it('nothing on a clean app, a plan is only calculated again', () => {
    expect(lossOf(empty, false)).toBe('none');
    expect(lossOf({ ...empty, waypoints: [1] }, false)).toBe('plan');
    expect(lossOf({ ...empty, waypoints: [1, 2], activeRoute: calculated }, false)).toBe('plan');
  });

  it('a file, a sketch, chosen spots, a text and a promised surface would be lost', () => {
    expect(lossOf(empty, true)).toBe('work');
    expect(lossOf({ ...empty, gpx: {} }, false)).toBe('work');
    expect(lossOf({ ...empty, activeRoute: { kind: 'gpx' } }, false)).toBe('work');
    expect(lossOf({ ...empty, manualLine: [1] }, false)).toBe('work');
    expect(lossOf({ ...empty, urbanSelection: ['Lesná'] }, false)).toBe('work');
    expect(lossOf({ ...empty, waypoints: [1, 2], plannerMode: 'manual' }, false)).toBe('work');
    expect(lossOf({ ...empty, waypoints: [1, 2], activeRoute: { ...calculated, strictPaved: true } }, false)).toBe('work');
  });
});

describe('switching to a new version', () => {
  const back = { riding: false, loss: 'none' as const, touched: false, reloadedLately: false };
  it('on its own only right after a return with nothing in progress', () => {
    expect(updateStep(back)).toBe('reload');
    expect(updateStep({ ...back, touched: true })).toBe('tell');
    expect(updateStep({ ...back, loss: 'plan' })).toBe('tell');
    expect(updateStep({ ...back, loss: 'work' })).toBe('tell');
  });
  it('never in a circle and never during a ride', () => {
    expect(updateStep({ ...back, reloadedLately: true })).toBe('tell');
    expect(updateStep({ ...back, riding: true })).toBe('wait');
  });
});
