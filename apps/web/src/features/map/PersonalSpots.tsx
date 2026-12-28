import { useState } from 'react';
import { Alert, Box, Button, MenuItem, TextField, Typography } from '@mui/material';
import { useI18n } from '../../i18n';
import { currentPosition } from '../../hooks/routePlanner';
import { mapCenter } from '../../services/mapHandle';
import { surfaces, urbanSpots, type Surface, type UrbanSpot } from './urbanSpots';
import type { PersonalSpots } from './urbanChoice';

const key = 'bce-urban-local-v1';
export function usePersonalSpots() {
  const [unavailable, setUnavailable] = useState(false);
  const [data, setData] = useState<PersonalSpots>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (saved && ['custom','favourites','visited','recent'].every(k => Array.isArray(saved[k]))) return saved;
    } catch { /* private browsing */ }
    return { custom: [], favourites: [], visited: [], recent: [] };
  });
  function save(next: PersonalSpots) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setUnavailable(false);
    } catch { setUnavailable(true); }
    setData(next);
  }
  return { data, save, unavailable };
}

async function thumbnail(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.75);
}

export function NewSpot({ custom, add }: { custom: UrbanSpot[]; add: (spot: UrbanSpot) => void }) {
  const { t } = useI18n();
  const [open, toggle] = useState(false);
  const [name, setName] = useState('');
  const [position, setPosition] = useState<UrbanSpot['position'] | null>(null);
  const [surface, setSurface] = useState<Surface>('asphalt');
  const [difficulty, setDifficulty] = useState('2');
  const [photo, setPhoto] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const duplicate = [...urbanSpots, ...custom].some(s => s.name.toLowerCase() === name.trim().toLowerCase());
  return <>
    <Button onClick={() => toggle(!open)} aria-expanded={open}>{t('urban.newSpot')}</Button>
    {open && <Box sx={{ display: 'grid', gap: 1.5, py: 1 }}>
      <Typography variant="caption">{t('urban.private')}</Typography>
      <TextField label={t('urban.name')} value={name} onChange={e => setName(e.target.value.slice(0, 60))}
        error={duplicate} helperText={duplicate ? t('urban.duplicate') : ''} />
      <TextField select label={t('cycle.surface')} value={surface} onChange={e => setSurface(e.target.value as Surface)}>
        {surfaces.map(s => <MenuItem key={s} value={s}>{t(`urban.${s}`)}</MenuItem>)}
      </TextField>
      <TextField select label={t('urban.rating')} value={difficulty} onChange={e => setDifficulty(e.target.value)}>
        {[1,2,3,4,5].map(d => <MenuItem key={d} value={String(d)}>{d}/5</MenuItem>)}
      </TextField>
      <Box>
        <Button disabled={busy} onClick={async () => {
          setBusy(true);
          try {
            const p = await currentPosition();
            setPosition(p);
            setError(p ? '' : t('urban.gpsError'));
          } finally { setBusy(false); }
        }}>GPS</Button>
        <Button disabled={busy} onClick={() => { setPosition(mapCenter()); setError(''); }}>{t('urban.center')}</Button>
        {position && <Typography>{position[1].toFixed(6)}, {position[0].toFixed(6)}</Typography>}
      </Box>
      <Button component="label" disabled={busy}>{t('urban.picture')}
        <input hidden type="file" accept="image/*" disabled={busy} onChange={async e => {
          const file = e.target.files?.[0];
          if (!file) return;
          setBusy(true);
          setPhoto(undefined);
          setError('');
          try { setPhoto(await thumbnail(file)); }
          catch { setError(t('urban.badPhoto')); }
          finally { setBusy(false); }
        }} />
      </Button>
      {photo && <img width="100%" src={photo} alt={name} />}
      {error && <Alert severity="warning">{error}</Alert>}
      <Button variant="contained" disabled={busy || !position || duplicate || !name.trim()} onClick={() => {
        if (!position) return;
        add({ name: name.trim(), surface, difficulty, position, photo, approximate: false, type: 'bike_area', source: '' });
        toggle(false); setPhoto(undefined); setName(''); setPosition(null); setError('');
      }}>{t('urban.save')}</Button>
    </Box>}
  </>;
}
