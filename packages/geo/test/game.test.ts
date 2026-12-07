import { describe, expect, it } from 'vitest';
import { InfraIndex, analyzeRoute } from '../src/matching';
import {
  computeProgress,
  findQuest,
  gameLengths,
  levelForXp,
  mergeRidden,
  riddenFromAnalysis,
  xpForLevel,
} from '../src/game';
import { ORIGIN, eastLine, feature } from './helpers';

const C8 = 'Stezka pro cyklisty - C8';
const V14 = 'Vyhrazený jízdní pruh pro cyklisty - V14';

describe('game: ridden metres from a route', () => {
  it('credits the matched feature with about the ridden length', () => {
    const path = feature(eastLine(0, 400), C8);
    const lane = feature(eastLine(0, 400, 200), V14);
    const a = analyzeRoute([eastLine(0, 300, 2)], new InfraIndex([path, lane]));
    const r = riddenFromAnalysis(a);
    expect(r[String(path.properties.id)]).toBeGreaterThan(270);
    expect(r[String(path.properties.id)]).toBeLessThan(310);
    expect(r[String(lane.properties.id)]).toBeUndefined();
  });
});

describe('game: merging rides', () => {
  const lengths = new Map([
    [1, 400],
    [2, 100],
  ]);

  it('counts only new ground: repeated laps add nothing, values are capped at the feature length', () => {
    const first = mergeRidden({}, { '1': 300 }, lengths);
    expect(first.newMetres).toBe(300);
    expect(first.newFeatures).toEqual([1]);
    const again = mergeRidden(first.ridden, { '1': 250 }, lengths);
    expect(again.newMetres).toBe(0);
    expect(again.newFeatures).toEqual([]);
    const more = mergeRidden(first.ridden, { '1': 900, '2': 30 }, lengths);
    expect(more.ridden['1']).toBe(400);
    expect(more.newMetres).toBe(100 + 30);
    expect(more.newFeatures).toEqual([]); // 30 of 100 m is below the discovery share
  });

  it('ignores features outside the explorable network', () => {
    const r = mergeRidden({}, { '99': 500 }, lengths);
    expect(r.newMetres).toBe(0);
    expect(r.ridden).toEqual({});
  });
});

describe('game: progress, levels and badges', () => {
  it('levels grow quadratically with XP', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(49)).toBe(1);
    expect(levelForXp(50)).toBe(2);
    expect(levelForXp(xpForLevel(10))).toBe(10);
    expect(levelForXp(xpForLevel(10) - 1)).toBe(9);
  });

  it('sums coverage by category and awards badges', () => {
    const path = feature(eastLine(0, 1000), C8);
    const lane = feature(eastLine(0, 1000, 200), V14);
    const cancelled = feature(eastLine(0, 1000, 400), 'Úsek byl zrušen');
    const feats = [path, lane, cancelled];
    expect(gameLengths(feats).has(cancelled.properties.id)).toBe(false);

    const empty = computeProgress(feats, {});
    expect(empty.share).toBe(0);
    expect(empty.level).toBe(1);
    expect(empty.badges.every((b) => !b.earned)).toBe(true);
    expect(empty.totalLength).toBeCloseTo(2000, -1);

    const p = computeProgress(feats, { [path.properties.id]: 800, [cancelled.properties.id]: 1000 });
    expect(p.riddenLength).toBeCloseTo(800, 6);
    expect(p.discovered).toBe(1);
    expect(p.xp).toBe(80 + 25);
    expect(p.level).toBe(levelForXp(105));
    expect(p.byCategory.find((c) => c.category === 'separated_path')!.discovered).toBe(1);
    expect(p.byCategory.find((c) => c.category === 'not_infrastructure')).toBeUndefined();
    const badge = (id: string) => p.badges.find((b) => b.id === id)!;
    expect(badge('first_path').earned).toBe(true);
    expect(badge('paths_25').earned).toBe(true);
    expect(badge('network_10').earned).toBe(true);
    expect(badge('km_5').progress).toBeCloseTo(0.16, 2);
    expect(badge('network_50').earned).toBe(false);
  });
});

describe('game: quest', () => {
  it('suggests the closest worthwhile undiscovered path and skips discovered or tiny ones', () => {
    const near = feature(eastLine(100, 600), C8);
    const far = feature(eastLine(5000, 600), C8);
    const tiny = feature(eastLine(0, 80, 20), C8);
    const lane = feature(eastLine(0, 2000, 40), V14);
    const feats = [near, far, tiny, lane];
    expect(findQuest(feats, {}, ORIGIN)!.featureId).toBe(near.properties.id);
    expect(findQuest(feats, { [near.properties.id]: 600 }, ORIGIN)!.featureId).toBe(far.properties.id);
    expect(findQuest(feats, {}, ORIGIN, [near.properties.id])!.featureId).toBe(far.properties.id);
    expect(findQuest(feats, { [near.properties.id]: 600, [far.properties.id]: 600 }, ORIGIN)).toBeNull();
  });
});
