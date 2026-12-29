import type { RouteCandidate, RouteRequest, RouteResponse } from '@bce/shared';
import { LOOP_DIRECTIONS, LOOP_LINE_FACTOR, loopRadius, loopThrough, loopWaypoints, radiusThrough, rescaleRadius, straightLength } from '@bce/geo';
import { RoutingError, type LoopProgress, type RoutingProvider } from './types';

/** Loops within ±10 % of the requested length are accepted without another attempt. */
export const LOOP_TOLERANCE = 0.1;
export const MIN_LOOP = 3000;
export const MAX_LOOP = 150000;
/** Requests per direction; a public server is slow and shared, so it gets fewer. */
const MAX_ATTEMPTS_OWN = 4;
const MAX_ATTEMPTS = 3;
/** Degrees by which a direction is turned when it cannot be routed; it stays the same direction. */
const TURNS = [0, 20, -20, 35];

/**
 * Plans round trips of about `targetDistance` from a single start: for each of four directions,
 * helper points on a ring around the start are routed by the engine (its primary, pleasant
 * variant); if the loop misses the target by more than 10 %, the ring is resized, and if it cannot be
 * routed, it is turned a little. The closest loop wins. Directions that fail are reported as warnings; nothing is ever invented.
 * With `via`, every loop also passes those places; when they alone fill the length, there is one loop just through them.
 */
export async function planLoops(engine: RoutingProvider, req: RouteRequest, { onCandidate, signal }: LoopProgress = {}): Promise<RouteResponse> {
  if (!engine.routeOnce) throw new RoutingError('Tento směrovač neumí plánovat okruhy.', 400);
  const target = req.targetDistance!;
  if (!(target >= MIN_LOOP && target <= MAX_LOOP)) throw new RoutingError(`Délka okruhu musí být ${MIN_LOOP / 1000}–${MAX_LOOP / 1000} km.`, 400);
  const start = req.waypoints[0];
  const via = req.via ?? [];
  const candidates: RouteCandidate[] = [];
  const warnings: string[] = [];
  let lastError: unknown;
  const attempts = engine.parallel ? MAX_ATTEMPTS_OWN : MAX_ATTEMPTS;

  const name = (c: RouteCandidate, code: string, variant: string): RouteCandidate => {
    const loop: RouteCandidate = { ...c, id: `loop-${code}`, variant, variantCode: `loop.${code}`, alternative: 0, targetDistance: target };
    onCandidate?.(loop);
    return loop;
  };

  const direct = via.length ? loopThrough(start, via, 0, 0) : [];
  if (via.length && straightLength(direct) * LOOP_LINE_FACTOR >= target * (1 - LOOP_TOLERANCE)) {
    const loop = name(await engine.routeOnce(direct, req), 'via', 'Okruh přes vybraná místa');
    return { provider: engine.id, attribution: engine.attribution, candidates: [loop], warnings };
  }

  const plan = async ({ code, bearing }: (typeof LOOP_DIRECTIONS)[number]): Promise<RouteCandidate | null> => {
    let radius = via.length ? radiusThrough(start, via, bearing, target) : loopRadius(target);
    let turned = 0;
    let short = 0;
    let long = 0;
    let best: RouteCandidate | null = null;
    for (let attempt = 0; attempt < attempts && !signal?.aborted; attempt++) {
      try {
        const heading = (bearing + (TURNS[turned] ?? 0) + 360) % 360;
        const points = via.length ? loopThrough(start, via, heading, radius) : [start, ...loopWaypoints(start, heading, radius), start];
        const c = await engine.routeOnce!(points, req);
        if (!best || Math.abs(c.distance - target) < Math.abs(best.distance - target)) best = c;
        if (Math.abs(c.distance / target - 1) <= LOOP_TOLERANCE) break;
        if (via.length && !radius) break; // already without the ring: it cannot be shorter
        if (c.distance < target) short = radius;
        else long = radius;
        // the length jumps with the radius: between a short and a long loop the middle is a better guess than the ratio
        radius = short && long ? (short + long) / 2 : via.length
            ? radiusThrough(start, via, heading, target, c.distance / straightLength(points))
            : rescaleRadius(radius, target, c.distance);
      } catch (e) {
        lastError = e;
        // a helper point fell into a place without a way (a rail yard, a fenced area): turn the ring a little
        if (!(e instanceof RoutingError && e.statusCode === 422) || ++turned >= TURNS.length) break;
      }
    }
    if (!best) return null;
    return name(best, code, `Okruh – směr ${code}`);
  };
  // our own server takes the directions side by side; a public one gets them one by one
  const started = engine.parallel ? LOOP_DIRECTIONS.map(plan) : null;
  for (const [i, dir] of LOOP_DIRECTIONS.entries()) {
    const loop = await (started?.[i] ?? plan(dir));
    if (loop) {
      candidates.push(loop);
    } else {
      warnings.push(`Okruh směrem ${dir.code} se nepodařilo naplánovat.`);
    }
  }
  if (!candidates.length) {
    if (lastError instanceof RoutingError) throw lastError;
    throw new RoutingError('Okruh se nepodařilo naplánovat.', 502);
  }
  return { provider: engine.id, attribution: engine.attribution, candidates, warnings };
}

/** A request asks for loop planning: round trip from one start with a target length. */
export const isLoopRequest = (req: RouteRequest) => !!req.roundTrip && !!req.targetDistance && req.waypoints.length === 1;
