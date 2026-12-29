import { useEffect, useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { toast } from 'sonner';
import { currentPlanUrl } from '../hooks/usePlanSharing';
import { useI18n } from '../i18n';
import { appVersion, applyUpdate, checkForUpdate, currentLoss, useUpdate } from '../services/update';
import { lossOf } from '../services/updateRules';
import { useAppStore } from '../store/useAppStore';
import { useNotify } from './Notifier';

const ID = 'bce-update';
/** The planned route goes along as a link and is calculated again. */
const update = () => applyUpdate(currentLoss() === 'plan' ? currentPlanUrl() : undefined);

/** "A new version is ready": stays until it is used or closed, and returns only with the next return to the app. */
export function UpdateNotice() {
  const { t } = useI18n();
  const tell = useUpdate((s) => s.tell);
  // the message must stay true when work starts or ends under it
  const work = useAppStore((s) => lossOf(s, false));
  useEffect(() => {
    if (!tell) {
      toast.dismiss(ID);
      return;
    }
    const loss = currentLoss();
    toast.info(t('update.ready'), {
      id: ID,
      duration: Infinity,
      description: loss === 'none' ? undefined : t(loss === 'plan' ? 'update.planStays' : 'update.workLost'),
      action: { label: t('update.apply'), onClick: update },
      onDismiss: () => useUpdate.setState({ tell: false }),
    });
  }, [tell, work, t]);
  return null;
}

/** Version of the app and a check by hand. */
export function UpdateSettings() {
  const { t } = useI18n();
  const notify = useNotify();
  const { watching, ready } = useUpdate();
  const [busy, setBusy] = useState(false);
  const version = appVersion();
  if (!watching) return null;
  const check = async () => {
    setBusy(true);
    const result = await checkForUpdate().finally(() => setBusy(false));
    if (result !== 'ready') notify(t(`update.${result}`), result === 'failed' ? 'warning' : 'success');
  };
  return (
    <Box sx={{ mb: 2 }} data-testid="update-settings">
      <Button fullWidth variant={ready ? 'contained' : 'outlined'} disabled={busy} onClick={ready ? update : check} data-testid="update-check" sx={{ minHeight: 44 }}>
        {t(busy ? 'update.checking' : ready ? 'update.applyLong' : 'update.check')}
      </Button>
      {version && <Typography variant="caption" color="text.secondary">{t('update.version', { version })}</Typography>}
    </Box>
  );
}
