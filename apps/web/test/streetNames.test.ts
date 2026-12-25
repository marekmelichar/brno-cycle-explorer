import { describe, expect, it } from 'vitest';
import type { VectorTileLayer } from '@mapbox/vector-tile';
import type { LngLat } from '@bce/shared';
import { namesInTile } from '../src/services/streetNames';
import { tilePos } from '../src/services/tripTiles';
import { vibratePattern } from '../src/services/rideVoice';

const P: LngLat = [16.618, 49.2055];
const [fx, fy] = tilePos(P, 14);
const [x, y] = [Math.floor(fx), Math.floor(fy)];
const [px, py] = [(fx - x) * 4096, (fy - y) * 4096];
/** Horizontal named lines at a distance (tile units, ~0.4 m each) from the point. */
const layer = (list: Array<{ name: string; class: string; off: number }>) =>
  ({ extent: 4096, length: list.length, feature: (i: number) => ({ type: 2, properties: list[i], loadGeometry: () => [[{ x: px - 100, y: py + list[i].off }, { x: px + 100, y: py + list[i].off }]] }) }) as unknown as VectorTileLayer;

describe('street names of turns', () => {
  const both = layer([{ name: 'Drobného', class: 'secondary', off: 2 }, { name: 'Stezka', class: 'path', off: 8 }]);
  it('a path does not get the name of the street next to it, and the other way round', () => {
    const look = (cls: 'cycleway' | 'main_road' | 'path') => ({ turn: 0, p: P, cls });
    expect(namesInTile(both, [look('main_road'), look('cycleway')], x, y)).toEqual(['Drobného', 'Stezka']);
    expect(namesInTile(layer([{ name: 'Drobného', class: 'secondary', off: 2 }]), [look('path')], x, y)).toEqual([null]);
  });
  it('a far street or a missing layer gives no name', () => {
    expect(namesInTile(layer([{ name: 'Daleká', class: 'minor', off: 200 }]), [{ turn: 0, p: P, cls: null }], x, y)).toEqual([null]);
    expect(namesInTile(undefined, [{ turn: 0, p: P, cls: null }], x, y)).toEqual([null]);
  });
});

it('left and right can be told apart by vibration', () => {
  expect(vibratePattern('sharp_left', 2)).not.toEqual(vibratePattern('slight_right', 2));
});
