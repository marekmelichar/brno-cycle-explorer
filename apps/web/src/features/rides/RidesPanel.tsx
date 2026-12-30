import { useState } from 'react';
import { Alert, Box, Button, ButtonBase, CircularProgress, Dialog, DialogActions, DialogTitle, TextField, Typography, useMediaQuery } from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import MapIcon from '@mui/icons-material/MapOutlined';
import SaveAltIcon from '@mui/icons-material/SaveAlt';
import { buildGpx, trackLines, type ExposureClass } from '@bce/geo';
import { ExposureBar, ExposureKey } from '../../components/ExposureBar';
import { useNotify } from '../../components/Notifier';
import { changeRide, removeRide, useOpenRide, useRideGain, useRides } from '../../hooks/useRides';
import { useI18n } from '../../i18n';
import { fmtDateTime, fmtDuration, fmtInt, fmtKm } from '../../services/format';
import { downloadText, linesBounds, safeFileName } from '../../services/geometry';
import type { FullRide, RideLog } from '../../services/rideDb';
import { carFreeShare } from '../../services/variant';
import { useAppStore } from '../../store/useAppStore';
import { FONT, FONT_HEAD } from '../../theme';
import { carsTotal, rideStats } from '../../services/rideStats';
import { RideCover, useCoverChange } from './RideCover';
import { RideShape } from './RideShape';

const HEAD = { fontFamily: FONT_HEAD, fontWeight: 800, lineHeight: 1 } as const;
const MAX_NAME = 80;

function RideRow({ ride }: { ride: RideLog }) {
  const set = useAppStore((s) => s.set);
  return (
    <ButtonBase
      onClick={() => set({ rideOpen: ride.id, sheet: 'half' })}
      data-testid="ride-row"
      sx={{ fontFamily: FONT, display: 'flex', width: '100%', px: 2, py: 1.25, gap: 1.5, textAlign: 'left', borderTop: '1px solid', borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' }, '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 } }}
    >
      {ride.thumb ? <Box component="img" src={ride.thumb} alt="" data-testid="ride-row-photo" sx={{ width: 64, height: 64, flexShrink: 0, objectFit: 'cover', borderRadius: '2px' }} /> : <RideShape lines={ride.shape} />}
      <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
        <Box component="span" sx={{ display: 'block', fontSize: 14, color: 'text.secondary' }}>{fmtDateTime(ride.startedAt)}</Box>
        <Box component="span" sx={{ ...HEAD, display: 'block', fontSize: 22, lineHeight: 1.1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ride.name}</Box>
        <Box component="span" sx={{ display: 'block', fontSize: 16, fontWeight: 600, mt: 0.25 }}>{fmtKm(ride.distance)} · {fmtDuration(ride.moving)}</Box>
      </Box>
    </ButtonBase>
  );
}

/** How much was ridden lately, and the longest ride. */
function Overview({ rides }: { rides: RideLog[] }) {
  const { t } = useI18n();
  const set = useAppStore((s) => s.set);
  const stats = rideStats(rides);
  return (
    <Box data-testid="rides-overview" sx={{ px: 2, pb: 1.5 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1 }}>
        {(['week', 'month', 'year'] as const).map((k) => (
          <Box key={k} data-testid={`rides-${k}`}>
            <Typography color="text.secondary" sx={{ fontSize: 14 }}>{t(`rides.${k}`)}</Typography>
            <Box sx={{ ...HEAD, fontSize: 28, whiteSpace: 'nowrap' }}>{fmtKm(stats[k].distance)}</Box>
            <Typography sx={{ fontSize: 14, mt: 0.25 }}>{t('rides.count', { count: stats[k].count })}</Typography>
          </Box>
        ))}
      </Box>
      {stats.longest && rides.length > 1 && (
        <Button onClick={() => set({ rideOpen: stats.longest!.id, sheet: 'half' })} data-testid="rides-longest" sx={{ minHeight: 48, mt: 0.5, px: 0, textAlign: 'left' }}>
          {t('rides.longest', { km: fmtKm(stats.longest.distance), name: stats.longest.name })}
        </Button>
      )}
    </Box>
  );
}

/** How much was ridden off the traffic and how much with cars. */
function Cars({ lengths, testid }: { lengths: Record<ExposureClass, number>; testid: string }) {
  const { t } = useI18n();
  const free = carFreeShare(lengths);
  return (
    <Box data-testid={testid}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, mb: 0.75 }}>
        <ExposureBar lengths={lengths} />
        {free.pct > 0 && <Box component="span" sx={{ fontSize: 16, fontWeight: 600, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{t(free.atLeast ? 'cars.shareAtLeast' : 'cars.share', { pct: free.pct })}</Box>}
      </Box>
      <ExposureKey lengths={lengths} />
      {lengths.unknown >= 20 && <Typography color="text.secondary" sx={{ px: 2, mt: 0.5, fontSize: 14 }}>{t('rides.carsUnknown')}</Typography>}
    </Box>
  );
}

/** Phones: folds the list, so the map with all rides gets the whole screen. */
function WholeMap({ rides }: { rides: RideLog[] }) {
  const { t } = useI18n();
  const phone = useMediaQuery('(max-width:899px)');
  const set = useAppStore((s) => s.set);
  const fitTo = useAppStore((s) => s.fitTo);
  if (!phone) return null;
  const show = () => {
    set({ sheet: 'peek' });
    const b = linesBounds(rides.flatMap((r) => r.shape));
    if (b) fitTo(b);
  };
  return (
    <Box sx={{ px: 2, pb: 1.5 }}>
      <Button fullWidth variant="outlined" startIcon={<MapIcon />} onClick={show} data-testid="rides-map" sx={{ minHeight: 48 }}>{t('rides.map')}</Button>
    </Box>
  );
}

function RideList() {
  const { t } = useI18n();
  const { data: rides, isError } = useRides();
  const cars = rides && carsTotal(rides);
  if (isError) return <Alert severity="error" sx={{ m: 2 }}>{t('rides.failed')}</Alert>;
  if (!rides) return <Box sx={{ p: 3, textAlign: 'center' }}><CircularProgress size={28} /></Box>;
  if (!rides.length) return <Typography data-testid="rides-empty" color="text.secondary" sx={{ px: 2, pb: 2 }}>{t('rides.empty')}</Typography>;
  return (
    <>
      <Overview rides={rides} />
      <WholeMap rides={rides} />
      <Typography data-testid="rides-total" sx={{ px: 2, pb: cars ? 1 : 1.5, fontSize: 18, fontWeight: 600 }}>
        {t('rides.all')} {t('rides.count', { count: rides.length })} · {fmtKm(rides.reduce((a, r) => a + r.distance, 0))}
      </Typography>
      {cars && <Box sx={{ pb: 1.5 }}><Cars lengths={cars} testid="rides-cars" /></Box>}
      {rides.map((r) => <RideRow key={r.id} ride={r} />)}
      <Typography color="text.secondary" sx={{ px: 2, py: 1.5, fontSize: 14, borderTop: '1px solid', borderColor: 'divider' }}>{t('rides.privacy')}</Typography>
    </>
  );
}

function Stat({ value, label, testid }: { value: string; label: string; testid: string }) {
  return (
    <Box>
      <Box data-testid={testid} sx={{ ...HEAD, fontSize: 32, whiteSpace: 'nowrap' }}>{value}</Box>
      <Typography color="text.secondary" sx={{ fontSize: 14, mt: 0.25 }}>{label}</Typography>
    </Box>
  );
}

function RideDetail({ ride }: { ride: FullRide }) {
  const { t } = useI18n();
  const notify = useNotify();
  const gain = useRideGain(ride);
  const cover = useCoverChange(ride);
  const [name, setName] = useState(ride.name);
  const [asking, setAsking] = useState(false);
  const failed = () => notify(t('rides.saveFailed'), 'error');
  const rename = () => {
    const next = name.trim();
    if (!next) return setName(ride.name);
    if (next !== ride.name) changeRide(ride.id, { name: next }).catch(failed);
  };
  const exportGpx = () => {
    const from = Date.parse(ride.startedAt) - (ride.track[0]?.[0]?.[2] ?? 0) * 1000;
    const segments = ride.track.map((part) => part.map(([lon, lat, s]) => ({ lon, lat, time: new Date(from + s * 1000).toISOString() })));
    downloadText(`${safeFileName(`${ride.startedAt.slice(0, 10)}-${ride.name}`)}.gpx`, buildGpx({ name: ride.name, segments }));
    notify(t('export.done'), 'success');
  };
  return (
    <Box data-testid="ride-detail" sx={{ px: 2, pb: 2.5 }}>
      {cover.input}
      <RideCover ride={ride} cover={cover}>
        <Typography color="text.secondary" sx={{ fontSize: 16 }}>{fmtDateTime(ride.startedAt)}</Typography>
        <Box data-testid="ride-detail-distance" sx={{ ...HEAD, fontSize: 'clamp(56px, 20vw, 80px)', lineHeight: 0.95, whiteSpace: 'nowrap', my: 1 }}>{fmtKm(ride.distance)}</Box>
      </RideCover>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, auto)', justifyContent: 'start', columnGap: 5, rowGap: 1.75 }}>
        <Stat testid="ride-detail-moving" value={fmtDuration(ride.moving)} label={t('rides.moving')} />
        <Stat testid="ride-detail-speed" value={ride.moving ? `${fmtInt((ride.distance / ride.moving) * 3.6)} km/h` : '–'} label={t('rides.speed')} />
        <Stat testid="ride-detail-gain" value={gain === null ? '–' : `${fmtInt(gain)} m`} label={t('rides.gain')} />
        <Stat testid="ride-detail-elapsed" value={fmtDuration(ride.elapsed)} label={t('rides.elapsed')} />
      </Box>
      {ride.cars && <Box sx={{ mx: -2, mt: 2.25 }}><Cars lengths={ride.cars} testid="ride-detail-cars" /></Box>}
      {ride.gaps > 0 && <Typography data-testid="ride-detail-gaps" sx={{ mt: 2, pl: 1.25, borderLeft: '5px solid', borderColor: 'secondary.main' }}>{t('rides.gaps', { count: ride.gaps })}</Typography>}
      <TextField
        fullWidth
        label={t('rides.name')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={rename}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).blur()}
        slotProps={{ htmlInput: { maxLength: MAX_NAME, 'data-testid': 'ride-name' } }}
        sx={{ mt: 2.5 }}
      />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.5, '& .MuiButton-root': { minHeight: 48 } }}>
        <Button variant="outlined" startIcon={<SaveAltIcon />} onClick={exportGpx} data-testid="ride-gpx">{t('rides.gpx')}</Button>
        {ride.thumb && <Button color="inherit" onClick={cover.choose} disabled={cover.busy} data-testid="ride-photo-change">{t('rides.photoChange')}</Button>}
        {ride.thumb && <Button color="inherit" onClick={cover.remove} disabled={cover.busy} data-testid="ride-photo-remove">{t('rides.photoRemove')}</Button>}
        <Button color="inherit" startIcon={<DeleteIcon />} onClick={() => setAsking(true)} data-testid="ride-delete">{t('rides.delete')}</Button>
      </Box>
      <Dialog open={asking} onClose={() => setAsking(false)}>
        <DialogTitle>{t('rides.deleteAsk')}</DialogTitle>
        <DialogActions sx={{ '& .MuiButton-root': { minHeight: 48 } }}>
          <Button onClick={() => setAsking(false)}>{t('rides.cancel')}</Button>
          <Button variant="contained" onClick={() => removeRide(ride.id).catch(failed)} data-testid="ride-delete-confirm">{t('rides.delete')}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

/** The diary of rides, or one of them. */
export function RidesPanel() {
  const { t } = useI18n();
  const open = useAppStore((s) => s.rideOpen);
  const { data, isPending, isError } = useOpenRide();
  if (open === null) return <Box data-testid="rides-panel"><RideList /></Box>;
  if (isError || (!isPending && !data)) return <Alert severity="error" sx={{ m: 2 }}>{t('rides.failed')}</Alert>;
  return data ? <RideDetail key={data.id} ride={data} /> : null;
}
