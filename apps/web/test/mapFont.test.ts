import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { StyleSpecification } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { MAP_FONT, applyMapFont, glyphRequest, scaleSize } from '../src/features/map/mapFont';

const dir = fileURLToPath(new URL('../src/features/map/glyphs/', import.meta.url));

describe('letters of the map', () => {
  it('has every font in the build, with the Czech letters', () => {
    for (const [name] of Object.values(MAP_FONT)) {
      expect(existsSync(`${dir}${name}`), name).toBe(true);
      expect(readdirSync(`${dir}${name}`).sort()).toEqual(['0-255.pbf', '256-511.pbf', '8192-8447.pbf']);
      const has = (file: string, code: number) => {
        // glyph message: tag 3, its length (1 or 2 bytes), then "id" = field 1 as a varint
        const id = code < 128 ? [8, code] : [8, (code & 127) | 128, code >> 7];
        const data = readFileSync(`${dir}${name}/${file}`);
        for (let i = data.indexOf(Buffer.from(id)); i >= 0; i = data.indexOf(Buffer.from(id), i + 1)) if (data[i - 2] === 0x1a || data[i - 3] === 0x1a) return true;
        return false;
      };
      for (const ch of 'áéíóúýÁÉÍÓÚÝAz09') expect(has('0-255.pbf', ch.charCodeAt(0)), `${name} ${ch}`).toBe(true);
      for (const ch of 'čďěňřšťůžČĎĚŇŘŠŤŮŽ') expect(has('256-511.pbf', ch.charCodeAt(0)), `${name} ${ch}`).toBe(true);
    }
  });

  it('loads our letters from the app, the missing ones from the basemap', () => {
    vi.stubGlobal('location', { href: 'https://app.test/?x=1' });
    const at = (font: string, range: string) => glyphRequest(`https://tiles.test/fonts/${encodeURIComponent(font)}/${range}.pbf`, { 'Sofia Sans Bold/0-255.pbf': '/assets/a.pbf' })?.url;
    expect(at('Sofia Sans Bold', '0-255')).toBe('https://app.test/assets/a.pbf');
    expect(at('Sofia Sans Bold', '1024-1279')).toBe('https://tiles.test/fonts/Noto%20Sans%20Regular/1024-1279.pbf');
    expect(at('Noto Sans Regular', '0-255')).toBeUndefined();
    expect(glyphRequest('https://tiles.test/planet/1/2/3.pbf')).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('scales sizes without moving the zoom out of the top', () => {
    expect(scaleSize(10, 2)).toBe(20);
    expect(scaleSize(['interpolate', ['linear'], ['zoom'], 8, 9, 12, 11], 2)).toEqual(['interpolate', ['linear'], ['zoom'], 8, 18, 12, 22]);
    expect(scaleSize({ stops: [[8, 9]] }, 2)).toEqual({ stops: [[8, 18]] });
  });

  it('tells water, places and signs apart', () => {
    const label = (id: string, font: string) => ({ id, type: 'symbol', source: 's', layout: { 'text-field': 'x', 'text-font': [font], 'text-size': 10 } });
    const style = { version: 8, sources: {}, layers: [label('waterway_line_label', 'Noto Sans Italic'), label('label_town', 'Noto Sans Regular'), label('highway-shield-non-us', 'Noto Sans Regular'), label('highway-name-minor', 'Noto Sans Regular')] } as unknown as StyleSpecification;
    expect(applyMapFont(style).layers.map((l) => (l.layout as Record<string, unknown>)['text-font'])).toEqual([MAP_FONT.water, MAP_FONT.place, MAP_FONT.plate, MAP_FONT.text]);
  });
});
