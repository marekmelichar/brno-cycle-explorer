import type { BasemapStyle } from '@bce/shared';

/** Basemaps to offer: a night sheet comes with its day sheet, it is not a choice of its own. */
export const pickableBasemaps = (all: BasemapStyle[]) => all.filter((b) => !b.nightOf);

/** The basemap to show: the chosen one (or the default), as its night sheet when there is one. */
export function resolveBasemap(all: BasemapStyle[], chosen: string | null, fallback: string, night: boolean): BasemapStyle | null {
  const picked = all.find((b) => b.id === chosen) ?? all.find((b) => b.id === fallback) ?? all[0] ?? null;
  const day = all.find((b) => b.id === picked?.nightOf) ?? picked;
  return (night && all.find((b) => b.nightOf === day?.id)) || day;
}
