import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import { useRoutePlanner } from '../../hooks/routePlanner';
import { useShownVariants } from '../../hooks/useVariants';
import { useI18n } from '../../i18n';
import { fmtDuration } from '../../services/format';
import { labelPoints } from '../../services/variant';
import { isEditingPlan, useAppStore } from '../../store/useAppStore';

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
    const at = labelPoints(variants.map((v) => v.c.coordinates));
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
    return () => {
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
