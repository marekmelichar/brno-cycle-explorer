import { describe, expect, it } from 'vitest';
import type { WeatherStep } from '@bce/shared';
import type { TFunction } from 'i18next';
import { adviceText } from '../src/features/home/RideToday';
import { rideAdvice, troubleOf } from '../src/services/rideDay';

const at = (h: number, day = 10) => new Date(2026, 5, day, h).getTime();
const step = (h: number, o: Partial<WeatherStep> = {}, day = 10): WeatherStep => ({ time: new Date(at(h, day)).toISOString(), temperature: 15, windSpeed: 3, windFrom: 0, precipitation: 0, symbol: 'cloudy', ...o });
/** Hours of a day; `bad` lists the rainy ones. */
const day = (from: number, bad: number[] = [], d = 10) => Array.from({ length: 24 - from }, (_, i) => step(from + i, bad.includes(from + i) ? { precipitation: 1 } : {}, d));

describe('a ride today?', () => {
  it('names what spoils an hour', () => {
    expect(troubleOf(step(1))).toBeNull();
    expect(troubleOf(step(1, { precipitation: 0.1 }))).toBeNull();
    expect(troubleOf(step(1, { precipitation: 0.5 }))).toBe('rain');
    expect(troubleOf(step(1, { symbol: 'rainandthunder', precipitation: 3 }))).toBe('storm');
    expect(troubleOf(step(1, { symbol: 'lightsnow' }))).toBe('snow');
    expect(troubleOf(step(1, { temperature: -6 }))).toBe('frost');
    expect(troubleOf(step(1, { windSpeed: 11 }))).toBe('wind');
  });
  it('yes until the evening, or until it starts raining', () => {
    expect(rideAdvice(day(10), at(10) + 60_000)).toMatchObject({ day: 'today', verdict: 'yes', until: null, trouble: null, temperature: [15, 15], wind: 3 });
    expect(rideAdvice(day(10, [14, 15]), at(10))).toMatchObject({ verdict: 'yes', until: at(14), trouble: 'rain' });
  });
  it('later when it clears up for at least two hours', () => {
    expect(rideAdvice(day(10, [10, 11, 13]), at(10))).toMatchObject({ verdict: 'later', from: at(14), until: null, trouble: 'rain' });
    expect(rideAdvice(day(10, [10, 11, 12, 17]), at(10))).toMatchObject({ verdict: 'later', from: at(13), until: at(17) });
  });
  it('no when there is no such time', () => {
    expect(rideAdvice(day(16, [16, 18, 20]), at(16))).toMatchObject({ verdict: 'no', trouble: 'rain', from: null });
  });
  it('talks about tomorrow in the evening', () => {
    const hours = [...day(21), ...day(0, [6, 7, 8], 11)];
    expect(rideAdvice(hours, at(21))).toMatchObject({ day: 'tomorrow', verdict: 'later', from: at(9, 11) });
    expect(rideAdvice(day(21), at(21))).toBeNull();
    expect(rideAdvice([], at(10))).toBeNull();
  });
});

describe('the advice in words', () => {
  const t = ((key: string) => key) as unknown as TFunction;
  it('does not promise the evening when it is already dark', () => {
    const a = rideAdvice(day(16), at(16))!;
    expect(adviceText(a, String, t)).toBe('rideDay.yes');
    expect(adviceText(a, String, t, true)).toBe('rideDay.yesDark');
  });
});
