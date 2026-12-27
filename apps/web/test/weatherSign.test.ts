import { describe, expect, it } from 'vitest';
import { weatherSign } from '../src/features/map/WeatherChip';

describe('weatherSign', () => {
  it('maps MET Norway symbol families', () => {
    expect(weatherSign('clearsky_day')).toBe('sun');
    expect(weatherSign('clearsky_night')).toBe('night');
    expect(weatherSign('partlycloudy_night')).toBe('cloud');
    expect(weatherSign('lightrainshowers_day')).toBe('rain');
    expect(weatherSign('heavyrain')).toBe('rain');
    expect(weatherSign('lightsleet')).toBe('sleet');
    expect(weatherSign('heavysnowshowers_day')).toBe('snow');
    expect(weatherSign('rainandthunder')).toBe('storm');
    expect(weatherSign('cloudy')).toBe('cloud');
    expect(weatherSign('something_new')).toBeNull(); // never a guess
    expect(weatherSign(null)).toBeNull();
  });
});
