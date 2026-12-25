import { useState, type ReactNode } from 'react';
import { Box, ButtonBase, Collapse, MenuItem, TextField, Typography } from '@mui/material';
import BarChartIcon from '@mui/icons-material/BarChart';
import DarkModeIcon from '@mui/icons-material/DarkModeOutlined';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import LightModeIcon from '@mui/icons-material/LightModeOutlined';
import SettingsIcon from '@mui/icons-material/SettingsOutlined';
import StairsIcon from '@mui/icons-material/StairsOutlined';
import TimelineIcon from '@mui/icons-material/Timeline';
import { SearchBox } from '../../components/SearchBox';
import { useAppConfig, useInfraProblem } from '../../hooks/data';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { FONT } from '../../theme';
import { InfraLegend, MapModes } from '../home/MapModes';
import { InfrastructurePanel } from '../infrastructure/InfrastructurePanel';
import { pickableBasemaps } from '../map/basemaps';
import { MapLayers } from '../map/MapLayers';
import { OverlayOpacity } from '../map/OverlayOpacity';

const FOCUS = { '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 } } as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box component="section" aria-label={title} sx={{ px: 2, pt: 1.5, pb: 2, borderTop: '1px solid', borderColor: 'divider' }}>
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
      sx={{ fontFamily: FONT, fontSize: 16, fontWeight: 600, minHeight: 56, px: 1.5, gap: 1.25, justifyContent: 'flex-start', textAlign: 'left', border: '1.5px solid', borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' }, ...FOCUS }}
    >
      {icon}
      {label}
    </ButtonBase>
  );
}

/** City layers one by one and the state of the data; opens by itself when the data has a problem. */
function CityLayers() {
  const { t } = useI18n();
  const problem = useInfraProblem();
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? problem;
  return (
    <Box sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
      <ButtonBase onClick={() => setChoice(!open)} aria-expanded={open} aria-controls="city-layers" data-testid="layers-toggle" sx={{ display: 'flex', width: '100%', minHeight: 56, px: 2, justifyContent: 'space-between', ...FOCUS }}>
        <Typography variant="subtitle1" component="span">{t('home.layers')}</Typography>
        {open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
      </ButtonBase>
      <Collapse in={open} id="city-layers">
        <InfrastructurePanel />
      </Collapse>
    </Box>
  );
}

/** What the map shows, and the tools used once in a while. Opened by the "Mapa" button on the map. */
export function MenuPanel() {
  const { t } = useI18n();
  const { data: config } = useAppConfig();
  const basemapId = useAppStore((s) => s.basemapId);
  const night = useAppStore((s) => s.night);
  const set = useAppStore((s) => s.set);
  const setTab = useAppStore((s) => s.setTab);
  const fitTo = useAppStore((s) => s.fitTo);
  return (
    <Box data-testid="menu-panel">
      {config?.cycle.available && (
        <Box sx={{ mx: 2, mb: 2, border: '1.5px solid', borderColor: 'text.primary' }}>
          <MapModes />
        </Box>
      )}
      <Box component="nav" aria-label={t('menu.tools')} sx={{ px: 2, pb: 2, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1 }}>
        <Tool icon={<TimelineIcon />} label={t('tabs.gpx')} testid="tool-gpx" onClick={() => setTab('gpx')} />
        <Tool icon={<StairsIcon />} label={t('tabs.stairs')} testid="tool-stairs" onClick={() => setTab('stairs')} />
        <Tool icon={<BarChartIcon />} label={t('tabs.stats')} testid="tool-stats" onClick={() => setTab('stats')} />
        <Tool icon={<SettingsIcon />} label={t('top.settings')} testid="tool-settings" onClick={() => set({ settingsOpen: true })} />
        <Tool icon={night ? <LightModeIcon /> : <DarkModeIcon />} label={t(night ? 'top.day' : 'top.night')} testid="night-toggle" onClick={() => set({ night: !night })} />
        <Tool icon={<InfoOutlinedIcon />} label={t('top.sources')} testid="tool-sources" onClick={() => set({ sourcesOpen: true })} />
      </Box>
      <Section title={t('menu.legend')}>
        <InfraLegend />
        {config && (
          <TextField
            select
            fullWidth
            label={t('top.basemap')}
            value={basemapId ?? config.defaultBasemap}
            onChange={(e) => set({ basemapId: e.target.value })}
            sx={{ mt: 2 }}
            data-testid="basemap-select"
          >
            {pickableBasemaps(config.basemaps).map((b) => (
              <MenuItem key={b.id} value={b.id}>{t(`basemap.${b.id}`, { defaultValue: b.label })}</MenuItem>
            ))}
          </TextField>
        )}
      </Section>
      <Section title={t('terrain.button')}>
        <MapLayers />
        <OverlayOpacity />
      </Section>
      <Section title={t('menu.find')}>
        <SearchBox
          onSelect={(r) => fitTo(r.bbox ?? [r.lon - 0.004, r.lat - 0.003, r.lon + 0.004, r.lat + 0.003])}
        />
      </Section>
      <CityLayers />
    </Box>
  );
}
