import type { RouteCandidate, RouteRequest, RouteResponse, LngLat } from '@bce/shared';
import { RoutingError, type RoutingProvider } from './types';

/** After the own server did not answer, ask the backup directly for this long. */
const PAUSE_MS = 60_000;

/**
 * No route between the points is an answer, not a failure; asking again elsewhere would not help.
 * A missing data file is a failure: the backup covers the whole world.
 */
const isAnswer = (e: unknown) => e instanceof RoutingError && e.statusCode >= 400 && e.statusCode < 500 && !/datafile/i.test(`${e.detail ?? e.message}`);

/** Own routing server first, a backup when it is down or has no data for the place. */
export class FallbackRoutingProvider implements RoutingProvider {
  readonly id: string;
  readonly available = true;
  private downUntil = 0;

  constructor(
    private readonly own: RoutingProvider,
    private readonly backup: RoutingProvider,
    private readonly warn: (reason: string) => void = () => undefined,
  ) {
    this.id = own.id;
  }

  /** The backup takes requests one by one by itself. */
  get parallel() {
    return this.own.parallel;
  }

  get description() {
    return this.own.description;
  }

  get attribution() {
    return this.own.attribution;
  }

  private async run<T>(call: (p: RoutingProvider) => Promise<T>): Promise<T> {
    if (Date.now() < this.downUntil) return call(this.backup);
    try {
      return await call(this.own);
    } catch (e) {
      if (isAnswer(e)) throw e;
      const reason = e instanceof Error ? e.message : String(e);
      if (!/datafile/i.test(reason)) this.downUntil = Date.now() + PAUSE_MS;
      this.warn(reason);
      return call(this.backup);
    }
  }

  route(req: RouteRequest): Promise<RouteResponse> {
    return this.run((p) => p.route(req));
  }

  routeOnce(points: LngLat[], req: Pick<RouteRequest, 'rideType' | 'preference'>): Promise<RouteCandidate> {
    return this.run((p) => {
      if (!p.routeOnce) throw new RoutingError('Tento směrovač neumí plánovat okruhy.', 400);
      return p.routeOnce(points, req);
    });
  }
}
