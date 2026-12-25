import { VectorTile, type VectorTileLayer } from '@mapbox/vector-tile';
import { osmClass, type OsmClass, type RidePoint, type RideTurn } from '@bce/geo';
import type { OsmInterval } from '@bce/shared';
import Pbf from 'pbf';
import { nearestLines, tilePos } from './tripTiles';

/** Vector tiles of the basemap: the router returns turns without street names, the tiles have them. */
const TILES = 'https://tiles.openfreemap.org/planet';
const Z = 14;
const WITHIN_M = 12;
/** Where behind the turn to look at the street; the crossing itself belongs to both. */
const LOOK_M = [15, 25, 40];

/** Ways named by their kind when they have no name of their own. */
const KINDS = ['cycleway', 'path', 'pedestrian', 'steps', 'track'] as const;
export type WayKind = (typeof KINDS)[number];
/** Where a turn leads: the name of the street, or at least what kind of way it is. */
export interface TurnWay {
  name: string | null;
  kind: WayKind | null;
}

interface Look {
  turn: number;
  p: RidePoint['p'];
  cls: OsmClass | null;
}

function looksAfter(turns: RideTurn[], points: RidePoint[], osm: OsmInterval[] | null | undefined, scale: number): Look[] {
  return turns.flatMap((t, turn) => {
    const end = turns[turn + 1]?.d ?? Infinity;
    // at least one look, also when the next turn comes at once
    const at = LOOK_M.map((m) => t.d + m).filter((d) => d < end - 5);
    return (at.length ? at : [(t.d + Math.min(end, t.d + 15)) / 2]).map((d) => {
      const tags = osm?.find((iv) => iv.to > d * scale)?.tags;
      let k = points.findIndex((p) => p.d >= d);
      if (k < 1) k = points.length - 1;
      const [a, b] = [points[k - 1], points[k]];
      const f = Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d || 1)));
      return { turn, cls: tags ? osmClass(tags) : null, p: [a.p[0] + (b.p[0] - a.p[0]) * f, a.p[1] + (b.p[1] - a.p[1]) * f] };
    });
  });
}

const isKind = (c: OsmClass | null): c is WayKind => !!c && (KINDS as readonly string[]).includes(c);

/** The most frequent value, the earlier one on a tie. */
function most<T>(list: T[]): T | null {
  const n = new Map<T, number>();
  list.forEach((x) => n.set(x, (n.get(x) ?? 0) + 1));
  return [...n].reduce<[T | null, number]>((a, b) => (b[1] > a[1] ? b : a), [null, 0])[0];
}

/** Names of the looks from one tile. A path along a street must not get the name of the street, and the other way round. */
export function namesInTile(layer: VectorTileLayer | undefined, looks: Look[], x: number, y: number): Array<string | null> {
  const extent = layer?.extent ?? 4096;
  const lat = looks[0]?.p[1] ?? 49;
  const within = (WITHIN_M * extent * 2 ** Z) / (40075016.7 * Math.cos((lat * Math.PI) / 180));
  const out = looks.map((): string | null => null);
  for (const paths of [true, false]) {
    const own = looks.map((l, i) => ({ l, i })).filter(({ l }) => (isKind(l.cls) && l.cls !== 'pedestrian') === paths);
    if (!own.length) continue;
    const pts = own.map(({ l }) => tilePos(l.p, Z)).map(([px, py]): [number, number] => [(px - x) * extent, (py - y) * extent]);
    nearestLines(layer, pts, within, (p) => paths === (p.class === 'path' || p.class === 'track')).forEach((p, k) => {
      out[own[k].i] = p?.name ? String(p.name) : null;
    });
  }
  return out;
}

let template: Promise<string> | null = null;
const tileUrl = () =>
  (template ??= fetch(TILES, { signal: AbortSignal.timeout(15_000) })
    .then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return ((await r.json()) as { tiles: string[] }).tiles[0];
    })
    .catch((e) => {
      template = null; // try again next time
      throw e;
    }));

/** Where each turn leads. Tiles that cannot be read leave only the kind of the way. */
export async function loadTurnWays(turns: RideTurn[], points: RidePoint[], osm: OsmInterval[] | null | undefined, scale: number): Promise<TurnWay[]> {
  const looks = looksAfter(turns, points, osm, scale);
  const names = looks.map((): string | null => null);
  const byTile = new Map<string, number[]>();
  looks.forEach((l, i) => {
    const key = tilePos(l.p, Z).map(Math.floor).join('/');
    byTile.set(key, [...(byTile.get(key) ?? []), i]);
  });
  const url = await tileUrl();
  const queue = [...byTile];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [x, y] = job[0].split('/').map(Number);
      const res = await fetch(url.replace('{z}', String(Z)).replace('{x}', String(x)).replace('{y}', String(y)), { signal: AbortSignal.timeout(15_000) }).catch(() => null);
      if (!res?.ok) continue;
      const tile = new VectorTile(new Pbf(new Uint8Array(await res.arrayBuffer())));
      const idx = job[1];
      namesInTile(tile.layers.transportation_name, idx.map((i) => looks[i]), x, y).forEach((n, k) => {
        names[idx[k]] = n;
      });
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return turns.map((_, turn) => {
    const own = looks.map((l, i) => ({ ...l, name: names[i] })).filter((l) => l.turn === turn);
    const cls = most(own.map((l) => l.cls));
    return { name: most(own.map((l) => l.name).filter((n) => n !== null)), kind: isKind(cls) ? cls : null };
  });
}
