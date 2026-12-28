import { Box } from '@mui/material';
import { SwitchRow } from '../../components/SwitchRow';
import { useAppConfig } from '../../hooks/data';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';

/** The four layers used most, always at hand in the menu; the others are folded under them. */
export function MainLayers() {
  const { t } = useI18n();
  const { data: config } = useAppConfig();
  const s = useAppStore();
  return (
    <Box role="group" aria-label={t('menu.shown')} data-testid="main-layers" sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 3 }}>
      {config?.cycle.available && <SwitchRow label={t('cycle.switch.routes')} checked={s.showCycleRoutes} onChange={(v) => s.set({ showCycleRoutes: v })} testid="cycle-routes-switch" />}
      <SwitchRow label={t('menu.city')} checked={s.showInfra} onChange={(v) => s.set({ showInfra: v })} testid="infra-switch" />
      {config?.cycle.available && (
        <>
          <SwitchRow label={t('cycle.switch.surface')} checked={s.showCycleSurface} onChange={(v) => s.set({ showCycleSurface: v })} testid="cycle-surface-switch" />
          <SwitchRow label={t('cycle.switch.poi')} checked={s.showCyclePoi} onChange={(v) => s.set({ showCyclePoi: v })} testid="cycle-poi-switch" />
        </>
      )}
    </Box>
  );
}
