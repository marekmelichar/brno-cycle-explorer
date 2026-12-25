import { expect, it } from 'vitest';
import { sunset } from '../src';

const near = (day: string, utc: string) => expect(Math.abs(sunset(new Date(`${day}T10:00:00Z`), [16.6, 49.2])! - Date.parse(`${day}T${utc}:00Z`))).toBeLessThan(6 * 60_000);

// expected times: sunrise API of MET Norway
it('sunset in Brno', () => {
  near('2026-03-20', '17:06');
  near('2026-06-21', '19:02');
  near('2026-12-21', '14:57');
  expect(sunset(new Date('2026-06-21T10:00:00Z'), [20, 75])).toBeNull();
});
