import { describe, expect, it } from 'vitest';
import { classifySurface } from '../src/index';
import rules from '../src/surface-rules.json';
import cases from './surface-cases.json';

describe('surface classification', () => {
  it.each(cases)('$why → $class', ({ tags, class: expected }) => {
    expect(classifySurface(tags)).toBe(expected);
  });

  it('lists every surface value in one class only', () => {
    const all = Object.values(rules.surface).flat();
    expect(new Set(all).size).toBe(all.length);
  });
});
