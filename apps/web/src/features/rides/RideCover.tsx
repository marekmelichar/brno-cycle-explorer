import { useRef, useState, type ReactNode } from 'react';
import { Box, Button, CircularProgress } from '@mui/material';
import AddPhotoIcon from '@mui/icons-material/AddAPhotoOutlined';
import { useNotify } from '../../components/Notifier';
import { changeRidePhoto, useRidePhoto } from '../../hooks/useRides';
import { useI18n } from '../../i18n';
import type { RideLog } from '../../services/rideDb';

/** Choosing, changing and removing the cover photo; `input` has to be on the page. */
export function useCoverChange(ride: RideLog) {
  const { t } = useI18n();
  const notify = useNotify();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const change = async (file: File | null) => {
    setBusy(true);
    try {
      await changeRidePhoto(ride.id, file);
    } catch {
      notify(t(file ? 'rides.photoFailed' : 'rides.saveFailed'), 'error');
    }
    setBusy(false);
  };
  const input = (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      hidden
      data-testid="ride-photo-file"
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) void change(f);
      }}
    />
  );
  return { input, busy, choose: () => ref.current?.click(), remove: () => void change(null) };
}
export type CoverChange = ReturnType<typeof useCoverChange>;

/** The cover photo with the headline of the ride on it; without a photo the way to add one and the headline under it. */
export function RideCover({ ride, cover, children }: { ride: RideLog; cover: CoverChange; children: ReactNode }) {
  const { t } = useI18n();
  const url = useRidePhoto(ride);
  if (!ride.thumb)
    return (
      <>
        <Button fullWidth variant="outlined" onClick={cover.choose} disabled={cover.busy} startIcon={cover.busy ? <CircularProgress size={20} color="inherit" /> : <AddPhotoIcon />} data-testid="ride-photo-add" sx={{ minHeight: 56, borderStyle: 'dashed', mb: 1.5 }}>
          {t('rides.photoAdd')}
        </Button>
        {children}
      </>
    );
  return (
    <Box sx={{ position: 'relative', mb: 1.75 }}>
      {/* the small copy stands in until the photo is read, so nothing jumps */}
      <Box component="img" src={url ?? ride.thumb} alt={t('rides.photoAlt', { name: ride.name })} data-testid="ride-photo" sx={{ display: 'block', width: '100%', aspectRatio: '3 / 2', objectFit: 'cover', borderRadius: '2px', bgcolor: 'var(--bce-tint)' }} />
      {/* the numbers stay readable on snow and on the sky, by day and by night */}
      <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, px: 1.5, pt: 7, pb: 0.5, color: '#fff', background: 'linear-gradient(transparent, rgba(0,0,0,.6) 45%, rgba(0,0,0,.8))', borderRadius: '0 0 2px 2px', '& .MuiTypography-root': { color: 'inherit' } }}>{children}</Box>
    </Box>
  );
}
