import type { LngLat, RouteCandidate, RouteRequest, RouteResponse } from '@bce/shared';

/** Loops take long: each one is handed over when it is ready, and the rest stops when nobody waits any more. */
export interface LoopProgress {
  onCandidate?: (c: RouteCandidate) => void;
  signal?: AbortSignal;
}

export interface RoutingProvider {
  readonly id: string;
  readonly available: boolean;
  readonly description: string;
  readonly attribution: string;
  /** Requests may run side by side: our own server, not a shared public one. */
  readonly parallel?: boolean;
  route(req: RouteRequest, progress?: LoopProgress): Promise<RouteResponse>;
  /** One route through `points` with the engine's primary variant for these options (used by the loop planner). */
  routeOnce?(points: LngLat[], req: Pick<RouteRequest, 'rideType' | 'preference'>): Promise<RouteCandidate>;
}

export type RoutingErrorCode = 'invalid' | 'no_route' | 'routing_not_configured' | 'routing_unavailable';

export class RoutingError extends Error {
  /** `detail`: raw upstream message (often English), shown after the translated text. */
  constructor(message: string, readonly statusCode = 502, readonly detail?: string) {
    super(message);
  }

  get code(): RoutingErrorCode {
    return this.statusCode === 400 ? 'invalid' : this.statusCode === 422 ? 'no_route' : this.statusCode === 503 ? 'routing_not_configured' : 'routing_unavailable';
  }
}

/** Used when no routing provider is configured – never fabricates routes. */
export class NoRoutingProvider implements RoutingProvider {
  readonly id = 'none';
  readonly available = false;
  readonly description = 'Automatické plánování není nakonfigurováno (ROUTING_PROVIDER=none).';
  readonly attribution = '';
  async route(): Promise<RouteResponse> {
    throw new RoutingError('Automatické plánování tras není nakonfigurováno.', 503);
  }
}
