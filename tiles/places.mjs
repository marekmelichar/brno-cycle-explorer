// Looks into the finished archive at a few known places (config.json, samplePlaces) and prints what is
// there. An empty place, or a way with a surface class but no surface tag, fails the build.
import Pbf from 'pbf';
import { VectorTile } from '@mapbox/vector-tile';

const Z = 14;

export async function checkPlaces(archive, places, bbox) {
  for (const { name, lon, lat } of places) {
    if (lon < bbox[0] || lat < bbox[1] || lon > bbox[2] || lat > bbox[3]) continue; // test build of another area
    const n = 2 ** Z;
    const r = (lat * Math.PI) / 180;
    const x = Math.floor(((lon + 180) / 360) * n);
    const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
    const tile = await archive.getZxy(Z, x, y);
    if (!tile) throw new Error(`${name}: no tile ${Z}/${x}/${y}`);
    const { layers } = new VectorTile(new Pbf(new Uint8Array(tile.data)));
    const all = (id) => Array.from({ length: layers[id]?.length ?? 0 }, (_, i) => layers[id].feature(i).properties);
    const count = (list, key) => Object.fromEntries(Object.entries(Object.groupBy(list, (p) => p[key])).map(([k, v]) => [k, v.length]));

    const [routes, ways, stops, spots, trails] = ['cycle_routes', 'cycle_ways', 'cycle_poi', 'cycle_spots', 'cycle_trails'].map(all);
    if (!routes.length || !ways.length) throw new Error(`${name}: ${routes.length} route and ${ways.length} way features in ${Z}/${x}/${y}`);
    const guessed = ways.filter((w) => w.class !== 'unknown' && !w.surface);
    if (guessed.length) throw new Error(`${name}: ${guessed.length} ways have a surface class without a surface tag`);

    console.log(`${name} (tile ${Z}/${x}/${y})`);
    console.log('  routes:', [...new Set(routes.map((p) => p.ref ?? p.name ?? '?'))].join(' | '));
    console.log('  surface:', JSON.stringify(count(ways, 'class')));
    console.log('  stops:', JSON.stringify(count(stops, 'type')), stops.filter((p) => p.name).slice(0, 6).map((p) => p.name).join(', '));
    console.log('  spots:', spots.map((p) => `${p.type}${p.name ? ` ${p.name}` : ''}`).join(', ') || '-');
    console.log('  trails:', JSON.stringify(count(trails, 'level')), [...new Set(trails.map((p) => p.name).filter(Boolean))].join(', '));
  }
}
