import { useState, type ReactNode } from 'react';
import { Box, Button, ButtonBase, MenuItem, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import BarChartIcon from '@mui/icons-material/BarChart';
import DarkModeIcon from '@mui/icons-material/DarkModeOutlined';
import InstallIcon from '@mui/icons-material/AddToHomeScreen';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import LightModeIcon from '@mui/icons-material/LightModeOutlined';
import SettingsIcon from '@mui/icons-material/SettingsOutlined';
import StairsIcon from '@mui/icons-material/StairsOutlined';
import TimelineIcon from '@mui/icons-material/Timeline';
import { CATEGORY_ORDER } from '@bce/shared';
import { Fold } from '../../components/Fold';
import { SearchBox } from '../../components/SearchBox';
import { useAppConfig, useInfraProblem } from '../../hooks/data';
import { useNotify } from '../../components/Notifier';
import { useCanRide } from '../../hooks/useRide';
import { canFullscreen, setFullscreen } from '../../services/fullscreen';
import { useInstall } from '../../services/install';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { FONT } from '../../theme';
import { MapModes } from '../home/MapModes';
import { CityLayers, DataStatus } from '../infrastructure/InfrastructurePanel';
import { pickableBasemaps } from '../map/basemaps';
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

function Tool({ icon, label, testid, pressed, onClick }: { icon: ReactNode; label: string; testid: string; pressed?: boolean; onClick: () => void }) {
  return (
    <ButtonBase
      onClick={onClick}
      data-testid={testid}
      aria-pressed={pressed}
      sx={{ fontFamily: FONT, fontSize: 16, fontWeight: 600, minHeight: 56, px: 1.5, gap: 1.25, justifyContent: 'flex-start', textAlign: 'left', border: '1.5px solid', borderColor: pressed ? 'text.primary' : 'divider', ...(pressed ? { bgcolor: 'text.primary', color: 'background.paper' } : { '&:hover': { bgcolor: 'action.hover' } }), '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 } }}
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

function Look() {
  const { t } = useI18n();
  const { data: config } = useAppConfig();
  const basemapId = useAppStore((s) => s.basemapId);
  const night = useAppStore((s) => s.night);
  const set = useAppStore((s) => s.set);
  return (
    <Section title={t('menu.look')}>
      <ToggleButtonGroup exclusive fullWidth value={night ? 'night' : 'day'} onChange={(_, v) => v && set({ night: v === 'night' })} aria-label={t('menu.look')} sx={{ mb: 2, '& .MuiToggleButton-root': { minHeight: 48, gap: 1 } }}>
        <ToggleButton value="day" data-testid="look-day"><LightModeIcon fontSize="small" /> {t('menu.day')}</ToggleButton>
        <ToggleButton value="night" data-testid="look-night"><DarkModeIcon fontSize="small" /> {t('menu.night')}</ToggleButton>
      </ToggleButtonGroup>
      {config && (
        <TextField select fullWidth label={t('top.basemap')} value={basemapId ?? config.defaultBasemap} onChange={(e) => set({ basemapId: e.target.value })} data-testid="basemap-select">
          {pickableBasemaps(config.basemaps).map((b) => <MenuItem key={b.id} value={b.id}>{t(`basemap.${b.id}`, { defaultValue: b.label })}</MenuItem>)}
        </TextField>
      )}
    </Section>
  );
}

/** What the map shows and what the lines mean, then the tools used once in a while. Opened by "Mapa" on the map. */
export function MenuPanel() {
  const app = useInstall();
  const touch = useCanRide();
  const fullscreen = useAppStore((s) => s.fullscreen);
  const notify = useNotify();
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
      <Section title={t('menu.tools')}>
        <Box component="nav" aria-label={t('menu.tools')} sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1 }}>
          <Tool icon={<TimelineIcon />} label={t('tabs.gpx')} testid="tool-gpx" onClick={() => setTab('gpx')} />
          <Tool icon={<StairsIcon />} label={t('tabs.stairs')} testid="tool-stairs" onClick={() => setTab('stairs')} />
          <Tool icon={<BarChartIcon />} label={t('tabs.stats')} testid="tool-stats" onClick={() => setTab('stats')} />
          <Tool icon={<SettingsIcon />} label={t('top.settings')} testid="tool-settings" onClick={() => set({ settingsOpen: true })} />
          {touch && canFullscreen() && (
            <Box data-fullscreen-switch sx={{ display: 'grid' }}>
              <Tool icon={<FullscreenIcon />} label={t('menu.fullscreen')} testid="tool-fullscreen" pressed={fullscreen} onClick={() => setFullscreen(!fullscreen)} />
            </Box>
          )}
          {app && <Tool icon={<InstallIcon />} label={t('menu.install')} testid="tool-install" onClick={() => (app.by === 'share' ? notify(t('menu.installShare'), 'info') : app.install())} />}
        </Box>
      </Section>
      <Look />
      <Section title={t('menu.find')}>
        <SearchBox size="medium" onSelect={(r) => fitTo(r.bbox ?? [r.lon - 0.004, r.lat - 0.003, r.lon + 0.004, r.lat + 0.003])} />
      </Section>
      <Box sx={{ px: 1, py: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
        <Button startIcon={<InfoOutlinedIcon />} onClick={() => set({ sourcesOpen: true })} data-testid="tool-sources">{t('infra.sourcesLink')}</Button>
      </Box>
    </Box>
  );
}
