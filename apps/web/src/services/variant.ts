import type { TFunction } from 'i18next';
import type { AppConfig, RouteCandidate } from '@bce/shared';

/** Candidate variant label in the UI language (server sends Czech text + a language-neutral code). */
export function variantLabel(c: Pick<RouteCandidate, 'variant' | 'variantCode' | 'alternative'>, t: TFunction): string {
  if (!c.variantCode) return c.variant;
  const base = t(`variants.${c.variantCode.replace('.', '_')}`, { defaultValue: c.variant });
  return c.alternative ? t('variants.alt', { label: base, n: c.alternative }) : base;
}

export const engineLabel = (e: { id: string; label: string }, t: TFunction) => t(`engines.${e.id}`, { defaultValue: e.label });

/** Short description of the enabled engines, e.g. "BRouter (cycling profiles on OSM) · Valhalla (bicycle profile)". */
export function enginesDescription(config: AppConfig | undefined, t: TFunction): string {
  if (!config) return '';
  const ids = config.routing.engines.map((e) => e.id);
  if (!ids.length) return config.routing.description;
  return ids.map((id) => (id === 'brouter' ? t('engines.descBrouter') : id === 'valhalla' ? t('engines.descValhalla') : id)).join(' · ');
}

export type VariantBadge = 'shortest' | 'quietest' | 'flattest';
export interface VariantFacts {
  id: string;
  distance: number;
  gain: number | null;
  noise?: RouteCandidate['noise'];
}

/** The one with the lowest value, when it beats the second one by at least the margin. */
function clearBest(list: Array<{ id: string; v: number }>, margin: (best: number) => number): string | null {
  if (list.length < 2) return null;
  const [a, b] = [...list].sort((x, y) => x.v - y.v);
  return b.v - a.v >= margin(a.v) ? a.id : null;
}

/** What each variant is clearly the best in; a difference nobody would notice on the bike earns nothing. */
export function variantBadges(list: VariantFacts[]): Map<string, VariantBadge[]> {
  const out = new Map<string, VariantBadge[]>(list.map((v) => [v.id, []]));
  const give = (id: string | null, b: VariantBadge) => id !== null && out.get(id)!.push(b);
  give(clearBest(list.map((v) => ({ id: v.id, v: v.distance })), (d) => d * 0.02), 'shortest');
  // share of the length above minus below the noise limits: 10 points clearly less noise
  const noisy = list.filter((v) => v.noise);
  give(clearBest(noisy.map((v) => ({ id: v.id, v: v.noise!.loudShare - v.noise!.quietShare })), () => 0.1), 'quietest');
  // comparable only when every variant has heights
  if (list.every((v) => v.gain !== null)) give(clearBest(list.map((v) => ({ id: v.id, v: v.gain! })), () => 10), 'flattest');
  return out;
}

/** Name of a variant for choosing: what it is best in, a loop by its direction, otherwise its character. */
export function variantTitle(c: Pick<RouteCandidate, 'variant' | 'variantCode' | 'alternative'>, badges: VariantBadge[], t: TFunction): string {
  if (c.variantCode?.startsWith('loop.')) return variantLabel(c, t);
  if (badges.length) {
    const text = badges.map((b) => t(`variantBadge.${b}`)).join(t('variantBadge.and'));
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  const base = c.variantCode ? t(`variantName.${c.variantCode.replace('.', '_')}`, { defaultValue: variantLabel({ ...c, alternative: 0 }, t) }) : c.variant;
  return c.variantCode && c.alternative ? `${base} ${c.alternative + 1}` : base;
}
