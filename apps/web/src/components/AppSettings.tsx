import { Box, Button } from '@mui/material';
import InstallIcon from '@mui/icons-material/AddToHomeScreen';
import { useCanRide } from '../hooks/useRide';
import { useI18n } from '../i18n';
import { canFullscreen, setFullscreen } from '../services/fullscreen';
import { useInstall } from '../services/install';
import { useAppStore } from '../store/useAppStore';
import { useNotify } from './Notifier';
import { SwitchRow } from './SwitchRow';

/** Full screen and the icon on the home screen, each only where the browser can do it. */
export function AppSettings() {
  const { t } = useI18n();
  const app = useInstall();
  const touch = useCanRide();
  const fullscreen = useAppStore((s) => s.fullscreen);
  const notify = useNotify();
  return (
    <>
      {touch && canFullscreen() && (
        <Box data-fullscreen-switch>
          <SwitchRow label={t('menu.fullscreen')} checked={fullscreen} onChange={setFullscreen} testid="fullscreen-switch" />
        </Box>
      )}
      {app && (
        <Button fullWidth variant="outlined" startIcon={<InstallIcon />} onClick={() => (app.by === 'share' ? notify(t('menu.installShare'), 'info') : app.install())} data-testid="tool-install" sx={{ mb: 2 }}>
          {t('menu.install')}
        </Button>
      )}
    </>
  );
}
