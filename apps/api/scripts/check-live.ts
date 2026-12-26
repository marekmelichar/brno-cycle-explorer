/**
 * Is the live site all right? Run by .github/workflows/live-check.yml; by hand:
 *   node apps/api/scripts/check-live.ts https://cyklo.nettio.eu
 * Node 22.18+ runs it as it is, so the workflow installs nothing: import only types here.
 */
import type { HealthResponse } from '@bce/shared';

const HOUR = 3.6e6;
/** The city data is fetched every 24 h: two missed days in a row are worth a message. */
const CITY_DATA_MAX_H = 72;
/** The server looks for a new cycling overlay every hour. */
const TILES_CHECK_MAX_H = 6;
/** Built every Monday from data up to two days old: older means that a weekly build is missing. */
const TILES_DATA_MAX_H = 10 * 24;

export function healthProblems(h: HealthResponse, now = Date.now()): string[] {
  const out: string[] = [];
  const tooOld = (what: string, iso: string | null, maxHours: number) => {
    const age = iso ? (now - Date.parse(iso)) / HOUR : NaN;
    if (!(age <= maxHours)) out.push(`${what}: ${iso ? `${Math.round(age)} h old (limit ${maxHours} h)` : 'never'}`);
  };
  if (h.status !== 'ok') out.push(`status is "${h.status}"`);
  tooOld('city data', h.dataset.lastRefreshed, CITY_DATA_MAX_H);
  if (!h.routing.available) out.push('routing is off');
  if (h.cycleTiles.available) {
    if (!h.cycleTiles.ready) out.push('cycling overlay is not loaded');
    tooOld('last check for a new cycling overlay', h.cycleTiles.lastChecked, TILES_CHECK_MAX_H);
    tooOld('data of the cycling overlay', h.cycleTiles.dataDate, TILES_DATA_MAX_H);
  }
  return out;
}

async function check(site: string): Promise<string[]> {
  const get = async (path: string, init?: RequestInit) => {
    const res = await fetch(site + path, { ...init, signal: AbortSignal.timeout(45_000) });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res;
  };
  const attempt = async (what: string, run: () => Promise<string[]>) => {
    try {
      return await run();
    } catch (e) {
      const cause = (e as { cause?: { code?: string } }).cause?.code;
      return [`${what}: ${e instanceof Error ? e.message : String(e)}${cause ? ` (${cause})` : ''}`];
    }
  };
  const found = await Promise.all([
    attempt('page', async () => ((await (await get('/')).text()).includes('id="root"') ? [] : ['page: not our app'])),
    attempt('API', async () => healthProblems((await (await get('/api/health')).json()) as HealthResponse)),
    // two public squares in the city centre
    attempt('route', async () => {
      const body = { waypoints: [[16.6081, 49.1951], [16.6078, 49.2003]], rideType: 'urban', preference: 'max_paths' };
      const res = await get('/api/route', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const { candidates } = (await res.json()) as { candidates?: unknown[] };
      return candidates?.length ? [] : ['route: no variants'];
    }),
  ]);
  return found.flat();
}

if (process.argv[1]?.endsWith('check-live.ts')) {
  const site = (process.argv[2] ?? '').replace(/\/$/, '');
  if (!/^https?:\/\//.test(site)) throw new Error('Usage: node check-live.ts https://site');
  // a deploy restarts the containers: only what is still wrong after two minutes counts
  let problems: string[] = [];
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise((r) => setTimeout(r, 40_000));
    problems = await check(site);
    if (!problems.length) break;
    console.log(`Attempt ${i + 1}:\n- ${problems.join('\n- ')}`);
  }
  if (!problems.length) console.log(`${site} is all right.`);
  for (const p of problems) console.log(`::error title=Live site::${p}`);
  process.exitCode = problems.length ? 1 : 0;
}
