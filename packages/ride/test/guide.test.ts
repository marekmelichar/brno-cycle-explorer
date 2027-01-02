import { describe, expect, it } from 'vitest';
import { destination, samplePoints, turnsAlong } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { NEW_GUIDE, OFF_ROUTE_MS, advanceRide, guideRide, newRide, watchLeft, type Guide, type GuideEvent, type Ride } from '../src';

const START: LngLat = [16.6, 49.2];
const east = (d: number, off = 0) => destination(destination(START, 90, d), 0, off);
const LINE = [0, 500, 530, 1000, 2000].map((d) => east(d));
const points = samplePoints([LINE], 25);
const total = points[points.length - 1].d;
const turns = turnsAlong(LINE, [{ i: 1, kind: 'left' }, { i: 2, kind: 'right' }, { i: 3, kind: 'left' }]);

/** A ride that only hears about positions, like the app with the display off. */
function rider() {
  let ride: Ride = newRide(false);
  let guide: Guide = NEW_GUIDE;
  const ask = (now: number): GuideEvent | null => {
    const next = guideRide(guide, { ride, turns, total, now });
    guide = next.guide;
    return next.event;
  };
  return {
    ask,
    at(s: number, d: number, { off = 0, speed = 5, accuracy = 8 } = {}) {
      ride = advanceRide(ride, points, { p: east(d, off), accuracy, heading: null, speed });
      return ask(s * 1000);
    },
  };
}

describe('announcing the turns', () => {
  it('should say each stage once when asked again with the same position', () => {
    const r = rider();
    expect(r.at(0, 100)).toBeNull();
    expect(r.at(60, 400)).toMatchObject({ kind: 'turn', silent: false, cue: { i: 0, stage: 1 } });
    expect(r.ask(61_000)).toBeNull();
    expect(r.at(78, 490)).toMatchObject({ kind: 'turn', silent: false, cue: { i: 0, stage: 2 } });
    expect(r.ask(79_000)).toBeNull();
  });
  it('should not speak again when the turn was already announced as "and then"', () => {
    const r = rider();
    r.at(0, 490);
    expect(r.at(4, 515)).toMatchObject({ kind: 'turn', silent: true, cue: { i: 1 } });
  });
  it('should stay silent while standing and go on with the next turn when positions come back after 7 minutes', () => {
    const r = rider();
    r.at(0, 400);
    expect(r.ask(200_000)).toBeNull();
    // the start was missed: the first two turns are behind already
    expect(r.at(444, 900)).toMatchObject({ kind: 'turn', silent: false, cue: { i: 2, stage: 1 } });
  });
  it('should announce the end once', () => {
    const r = rider();
    expect(r.at(0, 1985)).toEqual({ kind: 'arrived' });
    expect(r.at(2, 1995)).toBeNull();
  });
});

describe('leaving the route', () => {
  const off = { off: 300 };
  it('should say it once after a while when only positions tell the time', () => {
    const r = rider();
    r.at(0, 100);
    expect(r.at(2, 110, off)).toBeNull();
    expect(r.at(9, 120, off)).toBeNull();
    expect(r.at(10, 130, off)).toEqual({ kind: 'off' });
    expect(r.at(12, 140, off)).toBeNull();
  });
  it('should say it also when no new position comes', () => {
    const r = rider();
    r.at(0, 100);
    r.at(2, 110, off);
    expect(r.ask(2000 + OFF_ROUTE_MS)).toEqual({ kind: 'off' });
  });
  it('should count from the beginning when the rider came back or the signal was weak', () => {
    const r = rider();
    r.at(0, 100);
    r.at(2, 110, off);
    r.at(6, 110);
    expect(r.at(8, 120, off)).toBeNull();
    expect(r.at(14, 120, off)).toBeNull();
    r.at(15, 120, { accuracy: 1414 });
    expect(r.at(17, 120, off)).toBeNull();
    expect(r.at(25, 120, off)).toEqual({ kind: 'off' });
  });
  it('should say nothing when the first position after 7 minutes is off the route', () => {
    const r = rider();
    r.at(0, 100);
    expect(r.at(420, 300, off)).toBeNull();
  });
  it('should say nothing on the way to the route', () => {
    const r = rider();
    r.at(0, 100, off);
    expect(r.at(60, 120, off)).toBeNull();
  });
});

describe('recalculating', () => {
  const p = east(500, 300);
  it('should be due after a while off the route and start again when the rider is back', () => {
    const first = watchLeft(null, { left: true, now: 1000, p, last: null });
    expect(first).toEqual({ since: 1000, due: false });
    expect(watchLeft(first.since, { left: true, now: 1000 + OFF_ROUTE_MS, p, last: null })).toEqual({ since: 1000, due: true });
    expect(watchLeft(first.since, { left: false, now: 20_000, p, last: null })).toEqual({ since: null, due: false });
  });
  it('should wait after a failed try and without a position', () => {
    expect(watchLeft(1000, { left: true, now: 30_000, p, last: { at: 20_000, p, ok: false } }).due).toBe(false);
    expect(watchLeft(1000, { left: true, now: 30_000, p: null, last: null }).due).toBe(false);
  });
});
