import { useState } from 'react';
import { Box, Button, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Slider, TextField, Typography } from '@mui/material';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { DEFAULT_MATCH_OPTIONS, type MatchOptions } from '@bce/geo';
import { DEFAULT_PLACES } from '../services/places';
import { useAppStore } from '../store/useAppStore';
import { AppSettings } from './AppSettings';
import { BackupSection } from './BackupSection';
import { MapLookSettings } from './MapLookSettings';
import { useNotify } from './Notifier';
import { UpdateSettings } from './UpdateNotice';
import { setLang, useI18n } from '../i18n';

const FIELDS: Array<{ key: keyof MatchOptions; label: string; help: string; min: number; max: number; step: number; unit: string }> = [
  { key: 'tolerance', label: 'settings.f.tolerance.label', help: 'settings.f.tolerance.help', min: 3, max: 40, step: 1, unit: 'm' },
  { key: 'maxAngle', label: 'settings.f.maxAngle.label', help: 'settings.f.maxAngle.help', min: 10, max: 60, step: 5, unit: '°' },
  { key: 'step', label: 'settings.f.step.label', help: 'settings.f.step.help', min: 2, max: 25, step: 1, unit: 'm' },
  { key: 'maxGapFill', label: 'settings.f.maxGapFill.label', help: 'settings.f.maxGapFill.help', min: 0, max: 30, step: 1, unit: 'm' },
  { key: 'minRunLength', label: 'settings.f.minRunLength.label', help: 'settings.f.minRunLength.help', min: 0, max: 60, step: 5, unit: 'm' },
];

export function SettingsDialog() {
  const open = useAppStore((s) => s.settingsOpen);
  const opts = useAppStore((s) => s.matchOptions);
  const set = useAppStore((s) => s.set);
  const reset = useAppStore((s) => s.resetSettings);
  const [advanced, setAdvanced] = useState(false);
  const [clearing, setClearing] = useState(false);
  const notify = useNotify();
  const { t, lang } = useI18n();
  const clear = () => {
    localStorage.removeItem('bce-settings-v1');
    set({ savedRoutes: [], places: DEFAULT_PLACES });
    reset();
    setClearing(false);
    notify(t('settings.cleared'), 'success');
  };
  return (
    <Dialog open={open} onClose={() => set({ settingsOpen: false })} maxWidth="xs" fullWidth>
      <DialogTitle>{t('settings.title')}</DialogTitle>
      <DialogContent>
        <MapLookSettings />
        <TextField
          select
          fullWidth
          size="small"
          label={t('top.language')}
          value={lang}
          onChange={(e) => setLang(e.target.value as 'cs' | 'en')}
          sx={{ mb: 2 }}
          data-testid="lang-select"
        >
          <MenuItem value="cs">Čeština</MenuItem>
          <MenuItem value="en">English</MenuItem>
        </TextField>
        <AppSettings />
        <UpdateSettings />
        <BackupSection />
        <Button fullWidth onClick={() => setAdvanced(!advanced)} aria-expanded={advanced} aria-controls="settings-advanced" endIcon={advanced ? <ExpandLessIcon /> : <ExpandMoreIcon />} data-testid="settings-advanced-toggle" sx={{ minHeight: 48, px: 0, justifyContent: 'space-between' }}>
          {t('settings.advanced')}
        </Button>
        <Collapse in={advanced} id="settings-advanced">
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{t('settings.matching')}</Typography>
          {FIELDS.map((f) => (
            <Box key={f.key} sx={{ mb: 1 }}>
              <Typography variant="body2" id={`set-${f.key}`}>
                {t(f.label)}: <b>{opts[f.key]} {f.unit}</b>
              </Typography>
              <Slider
                size="small"
                min={f.min}
                max={f.max}
                step={f.step}
                value={opts[f.key]}
                onChange={(_, v) => set({ matchOptions: { ...opts, [f.key]: v as number } })}
                aria-labelledby={`set-${f.key}`}
              />
              <Typography variant="caption" color="text.secondary">
                {t(f.help)} {t('settings.default')}: {DEFAULT_MATCH_OPTIONS[f.key]} {f.unit}
              </Typography>
            </Box>
          ))}
        </Collapse>
      </DialogContent>
      <DialogActions sx={{ '& .MuiButton-root': { minHeight: 48 } }}>
        <Button
          color="error"
          onClick={() => setClearing(true)}
          data-testid="clear-data"
        >
          {t('settings.clearLocal')}
        </Button>
        <Button onClick={reset}>{t('settings.reset')}</Button>
        <Button variant="contained" onClick={() => set({ settingsOpen: false })}>
          {t('settings.done')}
        </Button>
      </DialogActions>
      <Dialog open={clearing} onClose={() => setClearing(false)} maxWidth="xs" fullWidth data-testid="clear-dialog">
        <DialogTitle>{t('settings.clearTitle')}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">{t('settings.clearText')}</Typography>
        </DialogContent>
        <DialogActions sx={{ '& .MuiButton-root': { minHeight: 48 } }}>
          <Button onClick={() => setClearing(false)} autoFocus>{t('settings.clearCancel')}</Button>
          <Button variant="contained" onClick={clear} data-testid="clear-confirm">{t('settings.clearConfirm')}</Button>
        </DialogActions>
      </Dialog>
    </Dialog>
  );
}
