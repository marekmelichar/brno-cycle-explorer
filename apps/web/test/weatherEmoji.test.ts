import { describe, expect, it } from 'vitest';
import { weatherEmoji } from '../src/features/map/WeatherChip';

describe('weatherEmoji', () => {
  it('maps MET Norway symbol families', () => {
    expect(weatherEmoji('clearsky_day')).toBe('☀️');
    expect(weatherEmoji('clearsky_night')).toBe('🌙');
    expect(weatherEmoji('lightrainshowers_day')).toBe('🌦️');
    expect(weatherEmoji('heavyrain')).toBe('🌧️');
    expect(weatherEmoji('rainandthunder')).toBe('⛈️');
    expect(weatherEmoji('cloudy')).toBe('☁️');
    expect(weatherEmoji(null)).toBe('·');
  });
});
