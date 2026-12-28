import type { Map as MlMap, LayerSpecification, RequestParameters, StyleSpecification } from 'maplibre-gl';

/**
 * Letters of our own sheets: Sofia Sans, as in the rest of the app. A style can name only one address
 * for its letters, so the basemap's stays and glyphRequest sends ours to the files built with the app.
 */
export const MAP_FONT = {
  text: ['Sofia Sans Medium'],
  place: ['Sofia Sans Bold'],
  water: ['Sofia Sans Medium Italic'],
  /** Numbers on signs. */
  plate: ['Sofia Sans Extra Condensed Bold'],
};
/** Sofia Sans is drawn smaller than Noto Sans, the font the sizes of the basemap are meant for. */
export const FONT_SCALE = 1.08;

const FILES = Object.fromEntries(
  Object.entries(import.meta.glob<string>('./glyphs/*/*.pbf', { query: '?url&no-inline', import: 'default', eager: true })).map(([path, url]) => [path.slice('./glyphs/'.length), url]),
);

/** For MapLibre's transformRequest: letters Sofia Sans does not have come from the basemap's Noto Sans. */
export function glyphRequest(url: string, files: Record<string, string> = FILES): RequestParameters | undefined {
  const m = /^(.*\/)(Sofia Sans[^/]*)\/(\d+-\d+\.pbf)/.exec(decodeURIComponent(url));
  if (!m) return undefined;
  const own = files[`${m[2]}/${m[3]}`];
  return { url: own ? new URL(own, location.href).href : `${m[1]}${encodeURIComponent('Noto Sans Regular')}/${m[3]}` };
}

type Size = number | unknown[] | { stops: [number, number][] } | undefined;
/** The zoom has to stay at the top of the expression, so its values are scaled one by one. */
export function scaleSize(size: Size, k: number): Size {
  if (size === undefined) return 16 * k;
  if (typeof size === 'number') return size * k;
  if (!Array.isArray(size)) return { ...size, stops: size.stops.map(([z, v]) => [z, v * k]) };
  if (size[0] === 'interpolate') return size.map((v, i) => (i > 2 && i % 2 === 0 ? scaleSize(v as Size, k) : v));
  return ['*', size, k];
}

const isPlace = (id: string) => /label_(village|town|city)/.test(id);

export function applyMapFont(style: StyleSpecification): StyleSpecification {
  const layers = style.layers.map((l): LayerSpecification => {
    if (l.type !== 'symbol' || !l.layout?.['text-field']) return l;
    const shield = /shield/.test(l.id);
    const now = JSON.stringify(l.layout['text-font'] ?? '');
    const font = shield ? MAP_FONT.plate : isPlace(l.id) || /Bold/.test(now) ? MAP_FONT.place : /Italic/.test(now) ? MAP_FONT.water : MAP_FONT.text;
    return { ...l, layout: { ...l.layout, 'text-font': font, 'text-size': scaleSize(l.layout['text-size'] as Size, shield ? 1.3 : FONT_SCALE) } } as LayerSpecification;
  });
  return { ...style, layers };
}

/** Fonts for our own labels on the current sheet; null when it has no letters. */
export function labelFonts(map: MlMap): { text: string[]; plate: string[]; own: boolean } | null {
  const style = map.getStyle();
  if (!style.glyphs) return null;
  const fonts = style.layers.map((l) => (l.type === 'symbol' ? l.layout?.['text-font'] : undefined)).filter((f): f is string[] => Array.isArray(f) && f.every((x) => typeof x === 'string') && f[0] !== 'literal');
  // a map made of images has no labels to take a font from; ours comes with the app
  const images = !fonts.length && style.layers.some((l) => l.type === 'raster');
  if (images || fonts.some((f) => f[0].startsWith('Sofia Sans'))) return { text: MAP_FONT.text, plate: MAP_FONT.plate, own: true };
  return fonts.length ? { text: fonts[0], plate: fonts[0], own: false } : null;
}
