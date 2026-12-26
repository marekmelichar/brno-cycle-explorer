/**
 * Builds src/features/map/glyphs: the letters of the map (signed distance fields, 24 px) from the same
 * Sofia Sans files the interface uses. The result is committed; run it again only to change the font:
 *   npm i --no-save fontnik@0.7.7 pbf@3 && node apps/web/scripts/map-fonts.mjs
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// MAP_FONTS_TOOLS: a folder with the two packages, when they are not installed here
const require = createRequire(process.env.MAP_FONTS_TOOLS ? `${process.env.MAP_FONTS_TOOLS}/x.js` : import.meta.url);
const fontnik = require('fontnik');
const Pbf = require('pbf');
const here = createRequire(import.meta.url);
const OUT = fileURLToPath(new URL('../src/features/map/glyphs/', import.meta.url));
const FONTS = {
  'Sofia Sans Medium': ['sofia-sans', '500-normal'],
  'Sofia Sans Bold': ['sofia-sans', '700-normal'],
  'Sofia Sans Medium Italic': ['sofia-sans', '500-italic'],
  'Sofia Sans Extra Condensed Bold': ['sofia-sans-extra-condensed', '700-normal'],
};
/** Latin with all Czech letters, and the dashes and quotes. */
const RANGES = [[0, 255], [256, 511], [8192, 8447]];
/** MapLibre centres text for fonts whose capitals have their middle here; Sofia Sans sits higher. */
const CAPITAL_MIDDLE = -17;

const render = (font, start, end) => new Promise((ok, no) => fontnik.range({ font, start, end }, (e, d) => (e ? no(e) : ok(d))));
const FIELDS = { 1: 'id', 3: 'width', 4: 'height', 5: 'left', 6: 'top', 7: 'advance' };
function glyphs(buffer) {
  const out = [];
  new Pbf(buffer).readFields((tag, _, pbf) => {
    if (tag !== 1) return;
    pbf.readMessage((t, _s, p) => {
      if (t !== 3) return;
      out.push(p.readMessage((k, g, q) => {
        if (k === 2) g.bitmap = q.readBytes();
        else if (FIELDS[k]) g[FIELDS[k]] = k === 5 || k === 6 ? q.readSVarint() : q.readVarint();
      }, {}));
    }, null);
  }, null);
  return out;
}
function encode(name, range, list) {
  const pbf = new Pbf();
  pbf.writeMessage(1, (_, p) => {
    p.writeStringField(1, name);
    p.writeStringField(2, range);
    for (const g of list)
      p.writeMessage(3, (_g, q) => {
        q.writeVarintField(1, g.id);
        if (g.bitmap) q.writeBytesField(2, g.bitmap);
        q.writeVarintField(3, g.width ?? 0);
        q.writeVarintField(4, g.height ?? 0);
        q.writeSVarintField(5, g.left ?? 0);
        q.writeSVarintField(6, g.top ?? 0);
        q.writeVarintField(7, g.advance ?? 0);
      }, null);
  }, null);
  return pbf.finish();
}

for (const [name, [pkg, style]] of Object.entries(FONTS)) {
  const root = dirname(here.resolve(`@fontsource/${pkg}/package.json`));
  const files = ['latin', 'latin-ext'].map((s) => readFileSync(`${root}/files/${pkg}-${s}-${style}.woff`));
  const h = glyphs(await render(files[0], 72, 72)).find((g) => g.id === 72);
  const shift = Math.round(CAPITAL_MIDDLE - (h.top - h.height / 2));
  mkdirSync(`${OUT}${name}`, { recursive: true });
  for (const [start, end] of RANGES) {
    const all = new Map();
    for (const f of files) for (const g of glyphs(await render(f, start, end))) if (!all.has(g.id)) all.set(g.id, { ...g, top: (g.top ?? 0) + shift });
    const list = [...all.values()].sort((a, b) => a.id - b.id);
    const data = encode(name, `${start}-${end}`, list);
    writeFileSync(`${OUT}${name}/${start}-${end}.pbf`, data);
    console.log(name, `${start}-${end}`, list.length, `${Math.round(data.length / 1024)} kB`);
  }
  if (pkg === 'sofia-sans') copyFileSync(`${root}/LICENSE`, `${OUT}LICENSE`);
}
