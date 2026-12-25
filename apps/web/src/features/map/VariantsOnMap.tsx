import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import type { LngLat } from '@bce/shared';
import { useRoutePlanner } from '../../hooks/routePlanner';
import { useShownVariants } from '../../hooks/useVariants';
import { useI18n } from '../../i18n';
import { fmtDuration } from '../../services/format';
import { labelPoints } from '../../services/variant';
import { isEditingPlan, useAppStore } from '../../store/useAppStore';

/** Room a label needs around itself, px. */
const [LABEL_W, LABEL_H] = [92, 48];

/** Moves labels along their lines until they do not cover each other, the ends of the route or the edge of the free map; null where there is no room. */
function freePlaces(map: MlMap, lines: LngLat[][], wanted: LngLat[]): Array<LngLat | null> {
  const every = <T,>(l: T[], n: number) => l.filter((_, k) => k % Math.max(1, Math.floor(l.length / n)) === 0);
  const drawn = lines.map((l) => every(l, 150).map((p) => map.project(p)));
  const el = map.getContainer();
  const phone = el.clientWidth < 900;
  const bottom = el.clientHeight * (phone ? 0.48 : 1) - 30;
  const taken = lines.length ? [map.project(lines[0][0]), map.project(lines[0][lines[0].length - 1])] : [];
  return lines.map((line, i) => {
    const target = map.project(wanted[i]);
    let best = wanted[i];
    let bestCost = Infinity;
    for (const p of [wanted[i], ...every(line, 80)]) {
      const q = map.project(p);
      const covers = taken.filter((o) => Math.abs(o.x - q.x) < LABEL_W && Math.abs(o.y - q.y) < LABEL_H).length;
      const outside = q.x < 50 || q.x > el.clientWidth - (phone ? 100 : 60) || q.y < 80 || q.y > bottom;
      // a label should not hide the lines of the others
      const hides = drawn.reduce((n, l, j) => n + (j === i ? 0 : l.filter((o) => Math.abs(o.x - q.x) < LABEL_W / 2 && Math.abs(o.y - q.y) < LABEL_H / 2).length), 0);
      const cost = covers * 10000 + hides * 150 + (outside ? 5000 : 0) + Math.hypot(q.x - target.x, q.y - target.y);
      if (cost < bestCost) [best, bestCost] = [p, cost];
    }
    if (bestCost >= 10000) return null;
    taken.push(map.project(best));
    return best;
  });
}

/** Time of each variant on its line, where the lines are farthest apart; a tap chooses the variant. */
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
      if (p) markers[i].setLngLat(p);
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
