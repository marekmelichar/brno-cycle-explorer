import { useState } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import CropFreeIcon from '@mui/icons-material/CropFree';
import type { LngLat } from '@bce/shared';
import { SearchBox } from '../../components/SearchBox';
import { currentPosition } from '../../hooks/routePlanner';
import { useI18n } from '../../i18n';
import { mapCenter } from '../../services/mapHandle';
import { shortName, type MyPlace } from '../../services/places';
import { useAppStore } from '../../store/useAppStore';

/** Sets the name and position of one of my places. */
export function PlaceDialog({ place, onClose }: { place: MyPlace; onClose: () => void }) {
  const { t } = useI18n();
  const savePlace = useAppStore((s) => s.savePlace);
  const deletePlace = useAppStore((s) => s.deletePlace);
  const exists = useAppStore((s) => s.places.some((p) => p.id === place.id));
  const { kind } = place;
  const [name, setName] = useState(place.name ?? '');
  const [position, setPosition] = useState<LngLat | null>(place.position);
  /** Where the position came from, so the user sees what is going to be saved. */
  const [source, setSource] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [noLocation, setNoLocation] = useState(false);

  const choose = (p: LngLat, label: string) => {
    setPosition([Number(p[0].toFixed(6)), Number(p[1].toFixed(6))]);
    setSource(label);
    setNoLocation(false);
  };
  const locate = async () => {
    setLocating(true);
    const p = await currentPosition();
    setLocating(false);
    if (p) choose(p, t('home.dialog.fromLocation'));
    else setNoLocation(true);
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" data-testid="place-dialog">
      <DialogTitle>{exists ? t('home.dialog.edit') : t('home.dialog.add')}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField size="small" label={t('home.dialog.name')} placeholder={t(`home.kind.${kind}`)} value={name} onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 30, 'data-testid': 'place-name' }} InputLabelProps={{ shrink: true }} />
          <Box>
            <SearchBox placeholder={t('home.dialog.search')} onSelect={(r) => {
                choose([r.lon, r.lat], r.label.split(',').slice(0, 2).join(','));
                // among more favourites a name is needed; the found one is a good start
                if (kind === 'other' && !name.trim()) setName(shortName(r.label).slice(0, 30));
              }} />
            <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
              <Button size="small" startIcon={locating ? <CircularProgress size={16} /> : <MyLocationIcon />} disabled={locating} onClick={locate}>
                {t('home.dialog.here')}
              </Button>
              <Button
                size="small"
                startIcon={<CropFreeIcon />}
                data-testid="place-map-center"
                onClick={() => {
                  const c = mapCenter();
                  if (c) choose(c, t('home.dialog.fromMap'));
                }}
              >
                {t('home.dialog.mapCenter')}
              </Button>
            </Stack>
          </Box>
          {noLocation && <Alert severity="warning">{t('planner.geoUnavailable')}</Alert>}
          <Typography variant="body2" data-testid="place-position" role="status">
            {position ? t('home.dialog.set', { where: source ?? `${position[1].toFixed(4)}, ${position[0].toFixed(4)}` }) : t('home.dialog.unset')}
          </Typography>
          <Typography variant="caption" color="text.secondary">{t('home.dialog.privacy')}</Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        {exists && (
          <Button color="error" sx={{ mr: 'auto' }} onClick={() => { deletePlace(place.id); onClose(); }}>
            {t('home.dialog.delete')}
          </Button>
        )}
        <Button onClick={onClose}>{t('home.dialog.cancel')}</Button>
        <Button
          variant="contained"
          disabled={!position}
          data-testid="place-save"
          onClick={() => {
            savePlace({ id: place.id, kind, name: name.trim() || null, position });
            onClose();
          }}
        >
          {t('home.dialog.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
