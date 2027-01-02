import { describe, expect, it } from 'vitest';
import { trackTime } from '../src';

describe('time of a position', () => {
  it('should be when it was measured, never out of the ride', () => {
    expect(trackTime(10_000, 15_000, 60_000)).toBe(5);
    expect(trackTime(10_000, 9000, 60_000)).toBe(0);
    expect(trackTime(10_000, 99_000, 60_000)).toBe(50);
  });
});
