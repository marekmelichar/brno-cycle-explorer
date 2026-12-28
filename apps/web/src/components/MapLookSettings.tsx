import { MenuItem, TextField, ToggleButton, ToggleButtonGroup } from '@mui/material';
import DarkModeIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeIcon from '@mui/icons-material/LightModeOutlined';
import { pickableBasemaps, resolveBasemap } from '../features/map/basemaps';
import { useAppConfig } from '../hooks/data';
import { useI18n } from '../i18n';
import { useAppStore } from '../store/useAppStore';

/** Day or night, and the basemap. */
export function MapLookSettings() {
  const { t } = useI18n();
  const { data: config } = useAppConfig();
  const basemapId = useAppStore((s) => s.basemapId);
  const night = useAppStore((s) => s.night);
  const set = useAppStore((s) => s.set);
  return (
    <>
      <ToggleButtonGroup exclusive fullWidth value={night ? 'night' : 'day'} onChange={(_, v) => v && set({ night: v === 'night' })} aria-label={t('menu.look')} sx={{ mb: 2, '& .MuiToggleButton-root': { minHeight: 48, gap: 1 } }}>
        <ToggleButton value="day" data-testid="look-day"><LightModeIcon fontSize="small" /> {t('menu.day')}</ToggleButton>
        <ToggleButton value="night" data-testid="look-night"><DarkModeIcon fontSize="small" /> {t('menu.night')}</ToggleButton>
      </ToggleButtonGroup>
      {config && (
        <TextField select fullWidth size="small" label={t('top.basemap')} value={resolveBasemap(config.basemaps, basemapId, config.defaultBasemap, false)?.id ?? ''} onChange={(e) => set({ basemapId: e.target.value })} sx={{ mb: 2 }} data-testid="basemap-select">
          {pickableBasemaps(config.basemaps).map((b) => <MenuItem key={b.id} value={b.id}>{t(`basemap.${b.id}`, { defaultValue: b.label })}</MenuItem>)}
        </TextField>
      )}
    </>
  );
}
