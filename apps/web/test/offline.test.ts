import { describe, expect, it } from 'vitest';
import { strategyFor, tileKey } from '../src/offline/strategy';

const ORIGIN = 'https://cyklo.nettio.eu';
const of = (url: string, method = 'GET', mode = 'cors') => strategyFor({ url: url.startsWith('/') ? ORIGIN + url : url, method, mode }, ORIGIN);

describe('service worker', () => {
  it('stores the app, the data of the city and the map', () => {
    expect(of('/?wp=16.6,49.2', 'GET', 'navigate')).toBe('page');
    expect(of('/assets/index-abc.js')).toBe('asset');
    expect(of('/api/infrastructure')).toBe('data');
    expect(of('https://tiles.openfreemap.org/styles/positron')).toBe('data');
    expect(of('https://tiles.openfreemap.org/planet')).toBe('data');
    expect(of('https://tiles.openfreemap.org/planet/20261216_001001_pt/14/8953/5606.pbf')).toBe('tile');
    expect(of('https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf')).toBe('tile');
    expect(of('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/2238/1401.png')).toBe('tile');
  });

  it('never touches positions, routes, searches and live data', () => {
    for (const url of ['/api/weather?lat=49.2&lon=16.6', '/api/geocode?q=domov', '/api/geocode/reverse?lat=49.2&lon=16.6', '/api/traffic', '/api/cycle/tiles.pmtiles', '/sw.js', 'https://a.tile-cyclosm.openstreetmap.fr/cyclosm/14/8945/5620.png', 'https://example.com/a.png']) expect(of(url), url).toBeNull();
    expect(of('/api/route', 'POST')).toBeNull();
    expect(of('/api/health', 'GET', 'navigate')).toBeNull();
  });

  it('one tile has one place for all versions of the map', () => {
    const a = tileKey('https://tiles.openfreemap.org/planet/20261216_001001_pt/14/8953/5606.pbf');
    const b = tileKey('https://tiles.openfreemap.org/planet/20261223_001001_pt/14/8953/5606.pbf');
    expect(a.key).toBe(b.key);
    expect(a.version).not.toBe(b.version);
    expect(tileKey('https://s3.amazonaws.com/x/1.png')).toEqual({ key: 'https://s3.amazonaws.com/x/1.png', version: '' });
  });
});
