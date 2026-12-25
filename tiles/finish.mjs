// Last step of the tile build: checks the archive, names it after its content and writes cycle.json,
// the small file the API polls. A broken or nearly empty build fails here, so it is never released.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PMTiles } from 'pmtiles';
import { checkPlaces } from './places.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'build');
const file = path.join(dir, 'cycle.pmtiles');
const config = JSON.parse(await readFile(path.join(dir, '../config.json'), 'utf8'));

const bbox = process.env.BBOX ? process.env.BBOX.split(',').map(Number) : config.bbox;

const fh = await open(file);
const archive = new PMTiles({
  getKey: () => file,
  getBytes: async (offset, length) => {
    const { buffer, bytesRead } = await fh.read(Buffer.alloc(length), 0, length, offset);
    return { data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + bytesRead) };
  },
});
const header = await archive.getHeader();
const metadata = await archive.getMetadata();

const layers = metadata.vector_layers.map((l) => l.id);
const missing = ['cycle_routes', 'cycle_ways', 'cycle_poi', 'cycle_spots', 'cycle_trails'].filter((l) => !layers.includes(l));
if (missing.length) throw new Error(`Missing layers: ${missing.join(', ')}`);
const osmTimestamp = metadata['planetiler:osm:osmosisreplicationtime'];
if (!osmTimestamp || Number.isNaN(Date.parse(osmTimestamp))) throw new Error('The OSM extract has no timestamp');

await checkPlaces(archive, config.samplePlaces, bbox);
await fh.close();

const { size } = await stat(file);
const minSize = Number(process.env.MIN_SIZE ?? 1_000_000);
if (size < minSize) throw new Error(`Only ${size} bytes: the build looks incomplete`);

const hash = createHash('sha256');
for await (const chunk of createReadStream(file)) hash.update(chunk);
const sha256 = hash.digest('hex');
const name = `cycle-${sha256.slice(0, 12)}.pmtiles`;
await rename(file, path.join(dir, name));

const meta = { version: 1, file: name, size, sha256, bbox, minzoom: header.minZoom, maxzoom: header.maxZoom, osmTimestamp: new Date(osmTimestamp).toISOString(), builtAt: new Date().toISOString() };
await writeFile(path.join(dir, 'cycle.json'), `${JSON.stringify(meta, null, 2)}\n`);
console.log(meta);
