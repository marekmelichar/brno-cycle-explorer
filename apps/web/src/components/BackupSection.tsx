import { useRef, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material';
import SaveAltIcon from '@mui/icons-material/SaveAlt';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { setLang, useI18n } from '../i18n';
import { BackupError, MAX_BACKUP_BYTES, backupText, mergeBackup, parseBackup, restoreBackup, type Backup } from '../services/backup';
import { fmtDateTime } from '../services/format';
import { downloadText } from '../services/geometry';
import { MAX_PLACES } from '../services/places';
import { MAX_SAVED_ROUTES, useAppStore } from '../store/useAppStore';
import { useNotify } from './Notifier';

/** Local date, so a backup made after midnight does not carry yesterday's name. */
const fileName = (d = new Date()) => `cyklo-zaloha-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;

/** Saves my places, routes and settings to a file and loads them back. */
export function BackupSection() {
  const { t, lang } = useI18n();
  const notify = useNotify();
  const input = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<Backup | null>(null);

  const save = async () => {
    const name = fileName();
    const text = backupText(lang);
    // phones: the share sheet also sends the file straight to the other phone
    const file = new File([text], name, { type: 'application/json' });
    if (window.matchMedia?.('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (e) {
        if ((e as Error)?.name === 'AbortError') return; // the user closed the share sheet
      }
    }
    downloadText(name, text, 'application/json');
    notify(t('settings.backup.saved', { file: name }), 'success');
  };

  const read = async (f: File) => {
    if (f.size > MAX_BACKUP_BYTES) return notify(t('settings.backup.tooBig'), 'error');
    try {
      setFound(parseBackup(await f.text()));
    } catch (e) {
      notify(t(`settings.backup.${e instanceof BackupError ? e.code : 'not_backup'}`), 'error');
    }
  };

  return (
    <Box sx={{ mb: 1 }} data-testid="backup">
      <Typography variant="subtitle1" component="h3">{t('settings.backup.title')}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{t('settings.backup.hint')}</Typography>
      <Stack spacing={1} sx={{ '& .MuiButton-root': { minHeight: 48, justifyContent: 'flex-start' } }}>
        <Button variant="outlined" startIcon={<SaveAltIcon />} onClick={save} data-testid="backup-save">{t('settings.backup.save')}</Button>
        <Button variant="outlined" startIcon={<UploadFileIcon />} onClick={() => input.current?.click()} data-testid="backup-load">{t('settings.backup.load')}</Button>
      </Stack>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="backup-file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void read(f);
        }}
      />
      {found && <RestoreDialog backup={found} onClose={() => setFound(null)} />}
    </Box>
  );
}

function RestoreDialog({ backup, onClose }: { backup: Backup; onClose: () => void }) {
  const { t } = useI18n();
  const notify = useNotify();
  const { left } = mergeBackup(backup, useAppStore.getState());
  const names = (n: string[]) => n.join(', ') || t('settings.backup.none');
  const load = () => {
    try {
      restoreBackup(backup);
      if (backup.lang) setLang(backup.lang);
      notify(t('settings.backup.loaded'), 'success');
      useAppStore.getState().set({ settingsOpen: false });
    } catch {
      notify(t('settings.backup.noRoom'), 'error');
    }
    onClose();
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" data-testid="restore-dialog">
      <DialogTitle>{t('settings.backup.loadTitle')}</DialogTitle>
      <DialogContent>
        <Box component="dl" sx={{ m: 0, mb: 2, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 2, rowGap: 0.75, '& dt': { color: 'text.secondary' }, '& dd': { m: 0, overflowWrap: 'anywhere' } }}>
          <dt>{t('settings.backup.from')}</dt>
          <dd>{fmtDateTime(backup.savedAt)}</dd>
          <dt>{t('settings.backup.places')}</dt>
          <dd>{names(backup.places.map((p) => p.name ?? t(`home.kind.${p.kind}`)))}</dd>
          <dt>{t('settings.backup.routes')}</dt>
          <dd>{names(backup.routes.map((r) => r.name))}</dd>
        </Box>
        <Typography variant="body2">{t('settings.backup.effect')}</Typography>
        {left.places > 0 && <Alert severity="warning" sx={{ mt: 2 }}>{t('settings.backup.leftPlaces', { max: MAX_PLACES, count: left.places })}</Alert>}
        {left.routes > 0 && <Alert severity="warning" sx={{ mt: 2 }}>{t('settings.backup.leftRoutes', { max: MAX_SAVED_ROUTES, count: left.routes })}</Alert>}
      </DialogContent>
      <DialogActions sx={{ '& .MuiButton-root': { minHeight: 48 } }}>
        <Button onClick={onClose}>{t('settings.backup.cancel')}</Button>
        <Button variant="contained" onClick={load} data-testid="restore-confirm">{t('settings.backup.confirm')}</Button>
      </DialogActions>
    </Dialog>
  );
}
