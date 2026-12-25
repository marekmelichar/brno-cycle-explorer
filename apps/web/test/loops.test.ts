import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOOP_STREAM, type RouteCandidate, type RouteRequest } from '@bce/shared';
import { haversine } from '@bce/geo';
import { api } from '../src/services/api';
import { loopsArea } from '../src/services/variant';

const req = { waypoints: [[16.6, 49.2]], rideType: 'ebike', preference: 'max_paths', roundTrip: true, targetDistance: 20000 } as RouteRequest;
const loop = (id: string) => ({ id, variant: 'směr', coordinates: [[16.6, 49.2]], distance: 1 }) as unknown as RouteCandidate;
const done = JSON.stringify({ done: { provider: 'x', attribution: 'y', warnings: ['w'] } });

/** A response that comes in the given pieces; `cut` = the connection breaks after them. */
function answer(pieces: Uint8Array[], cut = false) {
  let i = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (i < pieces.length) c.enqueue(pieces[i++]);
      else if (cut) c.error(new TypeError('network error'));
      else c.close();
    },
  });
  vi.stubGlobal('fetch', async () => new Response(body, { headers: { 'Content-Type': LOOP_STREAM } }));
}
const run = async () => {
  const seen: string[] = [];
  const result = await api.loops(req, (c) => seen.push(c.id), new AbortController());
  return { seen, result };
};
afterEach(() => vi.unstubAllGlobals());

describe('loops one by one', () => {
  it('reads lines cut anywhere, even inside a letter', async () => {
    const bytes = new TextEncoder().encode(`${JSON.stringify({ candidate: loop('a') })}\n${JSON.stringify({ candidate: loop('b') })}\n${done}\n`);
    answer(Array.from(bytes, (b) => Uint8Array.of(b)));
    const { seen, result } = await run();
    expect(seen).toEqual(['a', 'b']);
    expect(result).toMatchObject({ complete: true, provider: 'x', warnings: ['w'], candidates: [{ id: 'a', variant: 'směr' }, { id: 'b' }] });
  });
  it('keeps what has come when the connection drops', async () => {
    answer([new TextEncoder().encode(`${JSON.stringify({ candidate: loop('a') })}\n{"candi`)], true);
    expect((await run()).result).toMatchObject({ complete: false, candidates: [{ id: 'a' }] });
    answer([], true);
    await expect(run()).rejects.toMatchObject({ code: 'network' });
  });
  it('takes an ordinary answer and an error as before', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ provider: 'x', attribution: '', warnings: [], candidates: [loop('a')] }));
    expect(await run()).toMatchObject({ seen: [], result: { complete: true, candidates: [{ id: 'a' }] } });
    vi.stubGlobal('fetch', async () => Response.json({ error: 'ne', code: 'no_route' }, { status: 422 }));
    await expect(run()).rejects.toMatchObject({ status: 422, code: 'no_route' });
  });
  it('stops when it is not wanted any more', async () => {
    const abort = new AbortController();
    vi.stubGlobal('fetch', async () => {
      const body = new ReadableStream<Uint8Array>({ start: (c) => abort.signal.addEventListener('abort', () => c.error(abort.signal.reason)) });
      setTimeout(() => abort.abort(), 5);
      return new Response(body, { headers: { 'Content-Type': LOOP_STREAM } });
    });
    await expect(api.loops(req, () => undefined, abort)).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('shows room for loops in all directions', () => {
    const [w, s, e, n] = loopsArea([16.6, 49.2], 20000);
    expect(haversine([w, 49.2], [e, 49.2])).toBeGreaterThan(5000);
    expect(Math.abs(haversine([w, 49.2], [e, 49.2]) / haversine([16.6, s], [16.6, n]) - 1)).toBeLessThan(0.02);
  });
});
