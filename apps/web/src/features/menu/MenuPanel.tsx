import { useState, type ReactNode } from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import SettingsIcon from '@mui/icons-material/SettingsOutlined';
import StairsIcon from '@mui/icons-material/StairsOutlined';
import TimelineIcon from '@mui/icons-material/Timeline';
import { CATEGORY_ORDER } from '@bce/shared';
import { Fold } from '../../components/Fold';
import { SearchBox } from '../../components/SearchBox';
import { useAppConfig, useInfraProblem } from '../../hooks/data';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { FONT } from '../../theme';
import { MapModes } from '../home/MapModes';
import { CityLayers, DataStatus } from '../infrastructure/InfrastructurePanel';
import { MapLayers } from '../map/MapLayers';
import { OverlayOpacity } from '../map/OverlayOpacity';
import { MapLegend } from './MapLegend';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box component="section" aria-label={title} sx={{ px: 2, pt: 1.25, pb: 2, borderTop: '1px solid', borderColor: 'divider' }}>
      <Typography variant="subtitle1" component="h2" sx={{ mb: 1 }}>{title}</Typography>
      {children}
    </Box>
  );
}

function Tool({ icon, label, testid, onClick }: { icon: ReactNode; label: string; testid: string; onClick: () => void }) {
  return (
    <ButtonBase
      onClick={onClick}
      data-testid={testid}
      sx={{ fontFamily: FONT, fontSize: 16, fontWeight: 600, display: 'flex', width: '100%', minHeight: 52, px: 2, gap: 1.5, justifyContent: 'flex-start', textAlign: 'left', '&:hover': { bgcolor: 'action.hover' }, '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 } }}
    >
      {icon}
      {label}
    </ButtonBase>
  );
}

/** Every layer one by one, transparency and the city data; opens by itself when the data has a problem. */
function Layers() {
  const { t } = useI18n();
  const problem = useInfraProblem();
  const showInfra = useAppStore((s) => s.showInfra);
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? problem;
  return (
    <Fold id="menu-layers" title={showInfra ? t('menu.allLayers', { n: CATEGORY_ORDER.length }) : t('menu.moreLayers')} open={open} onToggle={() => setChoice(!open)} testid="layers-toggle">
      <Box sx={{ px: 2, pb: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <MapLayers />
        <CityLayers />
        <OverlayOpacity />
        <DataStatus />
      </Box>
    </Fold>
  );
}

/** What the map shows and what the lines mean, place search and the two tools. How the map looks is in the settings. */
export function MenuPanel() {
  const { t } = useI18n();
  const { data: config } = useAppConfig();
  const set = useAppStore((s) => s.set);
  const setTab = useAppStore((s) => s.setTab);
  const fitTo = useAppStore((s) => s.fitTo);
  return (
    <Box data-testid="menu-panel">
      {config?.cycle.available && (
        <Box sx={{ mx: 2, mb: 1.25, border: '1.5px solid', borderColor: 'text.primary' }}>
          <MapModes />
        </Box>
      )}
      <Box sx={{ px: 2, pb: 1.25 }}><MapLegend /></Box>
      <Layers />
      <Section title={t('menu.find')}>
        <SearchBox size="medium" onSelect={(r) => fitTo(r.bbox ?? [r.lon - 0.004, r.lat - 0.003, r.lon + 0.004, r.lat + 0.003])} />
      </Section>
      <Box component="nav" aria-label={t('menu.tools')} sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
        <Tool icon={<TimelineIcon />} label={t('tabs.gpx')} testid="tool-gpx" onClick={() => setTab('gpx')} />
        <Tool icon={<StairsIcon />} label={t('tabs.stairs')} testid="tool-stairs" onClick={() => setTab('stairs')} />
        <Tool icon={<SettingsIcon />} label={t('top.settings')} testid="tool-settings" onClick={() => set({ settingsOpen: true })} />
        <Tool icon={<InfoOutlinedIcon />} label={t('infra.sourcesLink')} testid="tool-sources" onClick={() => set({ sourcesOpen: true })} />
      </Box>
    </Box>
  );
}
