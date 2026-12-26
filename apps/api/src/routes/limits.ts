/** Route option for @fastify/rate-limit: `max` requests from one address per window; 0 = no limit. */
export const limited = (max: number, timeWindow = 60_000) => ({ rateLimit: max > 0 ? { max, timeWindow } : (false as const) });

/** Fetching a whole data set again by hand. */
export const REFRESH_LIMIT = limited(5, 10 * 60_000);
