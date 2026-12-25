import { useMemo, useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography, type ButtonProps } from '@mui/material';
import PhoneIcon from '@mui/icons-material/PhoneIphone';
import { encode } from 'uqr';
import { currentPlanUrl, useSharePlan } from '../../hooks/usePlanSharing';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';

/** Dark on white with a quiet zone in both themes: many cameras do not read an inverted code. */
function QrCode({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const qr = encode(text, { ecc: 'M', border: 4 });
    return { size: qr.size, path: qr.data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('') };
  }, [text]);
  return (
    <svg role="img" aria-label={label} data-testid="phone-qr" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" style={{ display: 'block', width: '100%', maxWidth: 360, margin: '0 auto' }}>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

export function PhoneDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const copy = useSharePlan();
  const [url] = useState(() => currentPlanUrl({ compact: true }));
  const picked = useAppStore((s) => s.selectedCandidateId !== null);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" data-testid="phone-dialog">
      <DialogTitle>{t('phone.title')}</DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2 }}>{t('phone.how')}</Typography>
        <Box sx={{ bgcolor: '#fff', border: '1.5px solid', borderColor: 'text.primary' }}><QrCode text={url} label={t('phone.qr')} /></Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>{t(picked ? 'phone.note' : 'phone.noteSaved')}</Typography>
      </DialogContent>
      <DialogActions sx={{ '& .MuiButton-root': { minHeight: 48 } }}>
        <Button onClick={copy} data-testid="phone-copy">{t('phone.copy')}</Button>
        <Button variant="contained" onClick={onClose} data-testid="phone-close">{t('phone.close')}</Button>
      </DialogActions>
    </Dialog>
  );
}

/** Button that hands the plan over to a phone by a QR code. The code is drawn here, no service is asked. */
export function SendToPhone(props: Pick<ButtonProps, 'variant' | 'sx' | 'fullWidth'>) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button {...props} startIcon={<PhoneIcon />} onClick={() => setOpen(true)} data-testid="send-to-phone">{t('phone.send')}</Button>
      {open && <PhoneDialog onClose={() => setOpen(false)} />}
    </>
  );
}
