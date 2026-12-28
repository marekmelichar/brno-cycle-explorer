import { LOOP_STREAM, type LoopLine } from '@bce/shared';
import type { AppConfig, GeocodeResult, InfrastructureResponse, RouteCandidate, RouteRequest, RouteResponse, StairsResponse, LngLat, NoiseProfile, TrafficResponse, WeatherResponse } from '@bce/shared';

import type { TFunction } from 'i18next';
import { currentLang } from '../i18n';

/** Server/network error. `message` is the server's Czech text; `code`/`detail` let other languages translate it. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly detail?: string) {
    super(message);
  }
}

/** Error text in the UI language: Czech uses the server's detailed message, English the translated code (+ upstream detail). */
export function apiErrorText(e: unknown, t: TFunction): string {
  if (e instanceof ApiError) {
    if (currentLang() === 'cs' || !e.code) return e.message;
    const base = t(`apiErrors.${e.code}`, { defaultValue: e.message });
    return e.detail && !base.endsWith('.') ? `${base}: ${e.detail}` : base;
  }
  return e instanceof Error ? e.message : String(e);
}

async function send(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(init?.timeoutMs ?? 90000) });
  } catch (e) {
    const name = (e as Error)?.name;
    if (name === 'AbortError') throw e;
    if (!navigator.onLine) throw new ApiError('Telefon je bez internetu. Zkus to, až bude signál.', 0, 'offline');
    throw new ApiError(name === 'TimeoutError' ? 'Server neodpověděl v časovém limitu.' : 'Nelze se spojit se serverem aplikace (API).', 0, name === 'TimeoutError' ? 'timeout' : 'network');
  }
}

async function read<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const b = (body ?? {}) as { error?: string; code?: string; detail?: string };
    throw new ApiError(b.error ?? `Chyba serveru (HTTP ${res.status}).`, res.status, b.code ?? 'server_error', b.detail);
  }
  return body as T;
}

const request = async <T>(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> => read<T>(await send(url, init));

const LOOPS_TIMEOUT_MS = 120_000;

/**
 * Loops one by one, each handed over when the server has it. A connection lost half way is not an
 * error: the result is `complete: false` with what has come.
 */
async function loops(req: RouteRequest, onCandidate: (c: RouteCandidate) => void, abort: AbortController): Promise<RouteResponse & { complete: boolean }> {
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    abort.abort();
  }, LOOPS_TIMEOUT_MS);
  try {
    const res = await send('/api/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: `${LOOP_STREAM}, application/json` },
      body: JSON.stringify(req),
      signal: abort.signal,
    });
    if (!res.ok || !res.body || !res.headers.get('content-type')?.includes(LOOP_STREAM)) return { ...(await read<RouteResponse>(res)), complete: true };
    const candidates: RouteCandidate[] = [];
    let rest: Omit<RouteResponse, 'candidates'> | null = null;
    const line = (text: string) => {
      if (!text.trim()) return;
      const l = JSON.parse(text) as LoopLine;
      if ('done' in l) {
        rest = l.done;
        return;
      }
      candidates.push(l.candidate);
      onCandidate(l.candidate);
    };
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let pending = '';
    for (;;) {
      const chunk = await reader.read().catch((e: unknown) => {
        if (abort.signal.aborted && !late) throw e; // not wanted any more
        return { done: true as const, value: undefined };
      });
      if (chunk.done) break;
      pending += decoder.decode(chunk.value, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop()!; // an unfinished line waits for the rest
      lines.forEach(line);
    }
    if (rest) return { ...(rest as Omit<RouteResponse, 'candidates'>), candidates, complete: true };
    if (!candidates.length) throw new ApiError('Nelze se spojit se serverem aplikace (API).', 0, 'network');
    return { provider: '', attribution: '', warnings: [], candidates, complete: false };
  } catch (e) {
    if (late && !(e instanceof ApiError)) throw new ApiError('Server neodpověděl v časovém limitu.', 0, 'timeout');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  config: () => request<AppConfig>('/api/config', { timeoutMs: 15000 }),
  infrastructure: () => request<InfrastructureResponse>('/api/infrastructure'),
  refreshInfrastructure: () => request<InfrastructureResponse>('/api/infrastructure/refresh', { method: 'POST' }),
  importInfrastructure: (geojson: unknown) =>
    request<InfrastructureResponse>('/api/infrastructure/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(geojson),
    }),
  route: (req: RouteRequest) => routeRequest(req),
  loops,
  stairs: () => request<StairsResponse>('/api/stairs', { timeoutMs: 30000 }),
  noiseProfile: (lines: LngLat[][]) =>
    request<NoiseProfile>('/api/noise/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lines }),
      timeoutMs: 30000,
    }),
  /** Snapped to a ~5 km grid on the server, so nearby positions share one cached forecast. */
  weather: (lat: number, lon: number) => request<WeatherResponse>(`/api/weather?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`, { timeoutMs: 20000 }),
  traffic: () => request<TrafficResponse>('/api/traffic', { timeoutMs: 30000 }),
  reverseGeocode: (lat: number, lon: number) =>
    request<{ label: string }>(`/api/geocode/reverse?lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`, { timeoutMs: 20000 }),
  /** viewbox = [minLon, minLat, maxLon, maxLat] of the visible map: results nearby rank first (search is worldwide). */
  geocode: (q: string, signal?: AbortSignal, viewbox?: [number, number, number, number]) =>
    request<{ results: GeocodeResult[] }>(
      `/api/geocode?q=${encodeURIComponent(q)}&lang=${currentLang()}${viewbox ? `&viewbox=${viewbox.map((v) => v.toFixed(4)).join(',')}` : ''}`,
      { signal },
    ),
};

export function routeRequest(req: RouteRequest, signal?: AbortSignal) {
  return request<RouteResponse>('/api/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
    signal,
    timeoutMs: 120000,
  });
}
