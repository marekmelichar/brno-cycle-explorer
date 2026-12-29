import { Button } from '@mui/material';
import type { LngLat } from '@bce/shared';
import { useI18n } from '../../i18n';
import { canAddSpot, useAppStore } from '../../store/useAppStore';

/** Leads the planned route through a place found on the map; shown only when there is a plan to add it to. */
export function AddToRoute({ name, position }: { name: string; position: LngLat }) {
  const { t } = useI18n();
  const possible = useAppStore((s) => canAddSpot(s) && !s.tripOpen && !s.waypoints.some((w) => w.position[0] === position[0] && w.position[1] === position[1]));
  if (!possible) return null;
  const add = () => {
    const s = useAppStore.getState();
    s.addSpot(position, name);
    s.set({ tab: 'planner', cycleDetail: null, selectedStairId: null, sheet: 'half' });
  };
  return <Button variant="outlined" onClick={add} data-testid="add-to-route" sx={{ mt: 1, minHeight: 44 }}>{t('via.addToRoute')}</Button>;
}
