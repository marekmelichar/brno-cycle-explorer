import { describe, expect, it } from 'vitest';
import { DEFAULT_TERRAIN_URL, loadConfig, parseTerrain } from '../src/config';

describe('terrain config', () => {
  it('defaults to the public terrarium tiles', () => {
    expect(parseTerrain({})).toMatchObject({ url: DEFAULT_TERRAIN_URL, encoding: 'terrarium', maxzoom: 15 });
  });
  it('can be turned off or replaced', () => {
    expect(parseTerrain({ TERRAIN_TILES_URL: 'none' })).toBeNull();
    expect(parseTerrain({ TERRAIN_TILES_URL: '' })).toBeNull();
    expect(parseTerrain({ TERRAIN_TILES_URL: 'https://dem.example/{z}/{x}/{y}.png', TERRAIN_ENCODING: 'mapbox', TERRAIN_MAXZOOM: '12' })).toMatchObject({
      encoding: 'mapbox',
      maxzoom: 12,
    });
  });
  it('aerial photos are the default basemap', () => {
    expect(loadConfig({}).defaultBasemap).toBe('cuzk-aerial');
  });
});
