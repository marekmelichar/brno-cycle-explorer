import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import type { LngLat } from '@bce/shared';
import { useRoutePlanner } from '../../hooks/routePlanner';
import { useShownVariants } from '../../hooks/useVariants';
import { useI18n } from '../../i18n';
import { fmtDuration } from '../../services/format';
import { labelPoints } from '../../services/variant';
import { isEditingPlan, useAppStore } from '../../store/useAppStore';

/** Half of a label with the room around it, px. */
const [HALF_W, HALF_H] = [46, 24];
/** Where a label may stand: on the line, or beside it. */
const SIDES = [[0, 0], [0, -30], [0, 30], [54, 0], [-54, 0], [46, -26], [-46, -26], [46, 26], [-46, 26]] as const;
interface Place { at: LngLat; offset: [number, number] }

/**
 * Places the labels along their lines so that they cover neither each other, nor the ends of the
 * route, nor more of the lines than needed; null where there is no room.
 */
function freePlaces(map: MlMap, lines: LngLat[][], wanted: LngLat[]): Array<Place | null> {
  const every = <T,>(l: T[], n: number) => l.filter((_, k) => k % Math.max(1, Math.floor(l.length / n)) === 0);
  const drawn = lines.map((l) => every(l, 150).map((p) => map.project(p)));
  const el = map.getContainer();
  const phone = el.clientWidth < 900;
  const bottom = el.clientHeight * (phone ? 0.48 : 1) - 30;
  const taken = lines.length ? [map.project(lines[0][0]), map.project(lines[0][lines[0].length - 1])] : [];
  return lines.map((line, i) => {
    const target = map.project(wanted[i]);
    let best: Place | null = null;
    let bestCost = 10000; // more = it would cover another label or an end of the route
    for (const at of [wanted[i], ...every(line, 60)]) {
      const p = map.project(at);
      // on a stretch shared with another variant nobody could tell whose time it is
      const shared = drawn.some((l, j) => j !== i && l.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 14));
      for (const [dx, dy] of SIDES) {
        const [x, y] = [p.x + dx, p.y + dy];
        const covers = taken.filter((o) => Math.abs(o.x - x) < HALF_W * 2 && Math.abs(o.y - y) < HALF_H * 2).length;
        const outside = x < 50 || x > el.clientWidth - (phone ? 100 : 60) || y < 80 || y > bottom;
        const hides = drawn.reduce((n, l) => n + l.filter((o) => Math.abs(o.x - x) < HALF_W && Math.abs(o.y - y) < HALF_H - 4).length, 0);
        const cost = covers * 10000 + hides * 40 + (shared ? 300 : 0) + (outside ? 5000 : 0) + Math.hypot(p.x - target.x, p.y - target.y);
        if (cost < bestCost) [best, bestCost] = [{ at, offset: [dx, dy] }, cost];
      }
    }
    if (best) {
      const p = map.project(best.at);
      taken.push(p.add(new maplibregl.Point(...best.offset)));
    }
    return best;
  });
}

/** Time of each variant at its line, where the lines are farthest apart; a tap chooses the variant. */
export function VariantsOnMap({ map }: { map: MlMap }) {
  const { t } = useI18n();
  const { selectCandidate } = useRoutePlanner();
  const variants = useShownVariants();
  const selectedId = useAppStore((s) => s.selectedCandidateId);
  const on = useAppStore((s) => s.tab === 'planner' && !s.tripOpen && !isEditingPlan(s));
  const pins = useRef(new Map<string, HTMLElement>());

  useEffect(() => {
    if (!on || variants.length < 2) return;
    const lines = variants.map((v) => v.c.coordinates);
    const at = labelPoints(lines);
    const markers = variants.map((v, i) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'bce-variant';
      el.dataset.testid = 'variant-pin';
      el.textContent = `~${fmtDuration(v.duration)}`;
      el.setAttribute('aria-label', t('planner.variantPin', { title: v.title, time: el.textContent }));
      el.addEventListener('click', (e) => {
        e.stopPropagation(); // not a click on the map under it
        selectCandidate(v.c);
      });
      pins.current.set(v.c.id, el);
      return new maplibregl.Marker({ element: el }).setLngLat(at[i]).addTo(map);
    });
    const place = () => freePlaces(map, lines, at).forEach((p, i) => {
      if (p) markers[i].setLngLat(p.at).setOffset(p.offset);
      markers[i].getElement().style.display = p ? '' : 'none'; // its time stays in the list
    });
    place();
    map.on('moveend', place);
    return () => {
      map.off('moveend', place);
      markers.forEach((m) => m.remove());
      pins.current.clear();
    };
  }, [map, on, variants, selectCandidate, t]);

  // apart from the markers: a choice must not take the focus from the pressed one
  useEffect(() => {
    pins.current.forEach((el, id) => el.setAttribute('aria-pressed', String(id === selectedId)));
  }, [selectedId, on, variants]);
  return null;
}
