import { CATEGORY_ORDER, type InfraCategory, type InfraFeature, type LngLat } from '@bce/shared';
import type { RouteAnalysis } from './matching';
import { haversine } from './distance';

/**
 * Game mode ("herní mapa"): the official network as a map to explore.
 *
 * Progress is stored per municipal feature as metres ridden on it (from matched route pieces). A
 * feature counts as discovered once at least DISCOVER_SHARE of its length was ridden. Riding the
 * same stretch again never adds more: per feature we keep the best single ride, capped at its length,
 * so XP measures new ground, not repeated laps.
 */

/** Share of a feature's length that must be ridden before it counts as discovered. */
export const DISCOVER_SHARE = 0.5;
/** XP: 1 per 10 m of newly ridden network, plus a bonus per discovered feature. */
export const XP_PER_METRE = 0.1;
export const XP_PER_FEATURE = 25;

/** Categories that are part of the explorable network (cancelled / banned sections are not). */
export const GAME_CATEGORIES: InfraCategory[] = CATEGORY_ORDER.filter((c) => c !== 'not_infrastructure');

/** Feature id (as string, for JSON storage) → metres ridden on it. */
export type RiddenMap = Record<string, number>;

/** Metres of each feature covered by one analysed route (only confidently matched pieces). */
export function riddenFromAnalysis(analysis: Pick<RouteAnalysis, 'pieces'>): RiddenMap {
  const out: RiddenMap = {};
  for (const p of analysis.pieces) {
    if (p.featureId === null || p.confidence === 'none') continue;
    const k = String(p.featureId);
    out[k] = (out[k] ?? 0) + p.length;
  }
  return out;
}

export function featureLength(f: InfraFeature): number {
  return f.properties.geodesicLength > 0 ? f.properties.geodesicLength : 0;
}

export interface MergeResult {
  ridden: RiddenMap;
  /** Metres of network ridden for the first time by this route. */
  newMetres: number;
  /** Features that became discovered by this route. */
  newFeatures: number[];
}

/** Adds one ride to the stored progress: per feature the better of the old and new value, capped at the feature length. */
export function mergeRidden(prev: RiddenMap, add: RiddenMap, lengths: Map<number, number>): MergeResult {
  const ridden: RiddenMap = { ...prev };
  let newMetres = 0;
  const newFeatures: number[] = [];
  for (const [k, m] of Object.entries(add)) {
    const len = lengths.get(Number(k));
    if (len === undefined || len <= 0) continue; // not part of the explorable network
    const before = Math.min(prev[k] ?? 0, len);
    const after = Math.max(before, Math.min(m, len));
    if (after <= before) continue;
    ridden[k] = after;
    newMetres += after - before;
    if (before < len * DISCOVER_SHARE && after >= len * DISCOVER_SHARE) newFeatures.push(Number(k));
  }
  return { ridden, newMetres, newFeatures };
}

/** Lengths of the explorable features, keyed by id. */
export function gameLengths(features: InfraFeature[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const f of features) if (GAME_CATEGORIES.includes(f.properties.category)) m.set(f.properties.id, featureLength(f));
  return m;
}

export const isDiscovered = (ridden: number | undefined, length: number) => length > 0 && (ridden ?? 0) >= length * DISCOVER_SHARE;

export interface CategoryProgress {
  category: InfraCategory;
  total: number;
  ridden: number;
  features: number;
  discovered: number;
}

export type BadgeId =
  | 'first_path'
  | 'km_5'
  | 'km_25'
  | 'km_100'
  | 'all_types'
  | 'paths_25'
  | 'contraflow_10'
  | 'network_10'
  | 'network_50';

export interface Badge {
  id: BadgeId;
  earned: boolean;
  /** 0–1 towards earning it. */
  progress: number;
}

export interface GameProgress {
  totalLength: number;
  riddenLength: number;
  share: number;
  features: number;
  discovered: number;
  xp: number;
  level: number;
  /** XP at which the current / next level starts. */
  levelXp: number;
  nextLevelXp: number;
  byCategory: CategoryProgress[];
  badges: Badge[];
}

/** Level L starts at 50·(L−1)² XP: level 2 after ~500 m, level 10 after ~40 km of new network. */
export const xpForLevel = (level: number) => 50 * (level - 1) ** 2;
export const levelForXp = (xp: number) => Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1;

/** The main kinds of infrastructure the "all types" badge asks for. */
const MAIN_TYPES: InfraCategory[] = ['separated_path', 'shared_path', 'reserved_lane', 'protective_lane', 'contraflow'];

export function computeProgress(features: InfraFeature[], ridden: RiddenMap): GameProgress {
  const cats = new Map<InfraCategory, CategoryProgress>(GAME_CATEGORIES.map((c) => [c, { category: c, total: 0, ridden: 0, features: 0, discovered: 0 }]));
  for (const f of features) {
    const cp = cats.get(f.properties.category);
    if (!cp) continue;
    const len = featureLength(f);
    if (len <= 0) continue;
    const r = Math.min(ridden[String(f.properties.id)] ?? 0, len);
    cp.total += len;
    cp.ridden += r;
    cp.features++;
    if (isDiscovered(r, len)) cp.discovered++;
  }
  const byCategory = [...cats.values()].filter((c) => c.features > 0);
  const totalLength = byCategory.reduce((a, c) => a + c.total, 0);
  const riddenLength = byCategory.reduce((a, c) => a + c.ridden, 0);
  const featureCount = byCategory.reduce((a, c) => a + c.features, 0);
  const discovered = byCategory.reduce((a, c) => a + c.discovered, 0);
  const xp = Math.round(riddenLength * XP_PER_METRE + discovered * XP_PER_FEATURE);
  const level = levelForXp(xp);
  const share = totalLength > 0 ? riddenLength / totalLength : 0;
  const cat = (c: InfraCategory) => cats.get(c)!;
  const km = riddenLength / 1000;
  const ratio = (v: number, goal: number) => (goal > 0 ? Math.min(1, v / goal) : 0);
  const pathsShare = cat('separated_path').total > 0 ? cat('separated_path').ridden / cat('separated_path').total : 0;
  const typesFound = MAIN_TYPES.filter((c) => cat(c).discovered > 0).length;
  const raw: Array<[BadgeId, number]> = [
    ['first_path', ratio(discovered, 1)],
    ['km_5', ratio(km, 5)],
    ['km_25', ratio(km, 25)],
    ['km_100', ratio(km, 100)],
    ['all_types', ratio(typesFound, MAIN_TYPES.length)],
    ['paths_25', ratio(pathsShare, 0.25)],
    ['contraflow_10', ratio(cat('contraflow').discovered, 10)],
    ['network_10', ratio(share, 0.1)],
    ['network_50', ratio(share, 0.5)],
  ];
  return {
    totalLength,
    riddenLength,
    share,
    features: featureCount,
    discovered,
    xp,
    level,
    levelXp: xpForLevel(level),
    nextLevelXp: xpForLevel(level + 1),
    byCategory,
    badges: raw.map(([id, progress]) => ({ id, progress, earned: progress >= 1 })),
  };
}

export interface Quest {
  featureId: number;
  category: InfraCategory;
  length: number;
  /** Distance from the reference point to the nearest vertex (m). */
  distance: number;
  bbox: [number, number, number, number];
}

/**
 * Next "expedition": an undiscovered stretch of separated or shared path near `near`, favouring long
 * ones (score = length / (distance + 500 m)). Short bits under 150 m are skipped as not worth a trip.
 */
export function findQuest(features: InfraFeature[], ridden: RiddenMap, near: LngLat, skip: number[] = []): Quest | null {
  let best: Quest | null = null;
  let bestScore = -1;
  for (const f of features) {
    const c = f.properties.category;
    if (c !== 'separated_path' && c !== 'shared_path') continue;
    const len = featureLength(f);
    if (len < 150 || isDiscovered(ridden[String(f.properties.id)], len) || skip.includes(f.properties.id)) continue;
    const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    let d = Infinity;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const line of lines)
      for (const p of line) {
        d = Math.min(d, haversine(near, p));
        minX = Math.min(minX, p[0]);
        minY = Math.min(minY, p[1]);
        maxX = Math.max(maxX, p[0]);
        maxY = Math.max(maxY, p[1]);
      }
    const score = len / (d + 500);
    if (score > bestScore) {
      bestScore = score;
      best = { featureId: f.properties.id, category: c, length: len, distance: d, bbox: [minX, minY, maxX, maxY] };
    }
  }
  return best;
}
