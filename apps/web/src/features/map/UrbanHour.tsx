import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, Typography } from '@mui/material';
import { useI18n } from '../../i18n';
import { useAppConfig } from '../../hooks/data';
import { newWaypointId, useAppStore } from '../../store/useAppStore';
import { ApiError, apiErrorText, routeRequest } from '../../services/api';
import { fmtKm } from '../../services/format';
import { linesBounds } from '../../services/geometry';
import { routeOfCandidate } from '../../services/variant';
import { urbanSpots, type UrbanSpot } from './urbanSpots';
import { MAX_STOPS, planHour, type UrbanPlan } from './urbanLoop';

export function PickSpot({ spot }: { spot: UrbanSpot }) {
  const { t } = useI18n();
  const names = useAppStore(s => s.urbanSelection);
  const picked = names.includes(spot.name);
  if (spot.approximate) return null;
  return (
    <Button size="small" variant={picked ? 'contained' : 'outlined'} sx={{ mr: 1, my: 0.75 }}
      aria-pressed={picked} disabled={!picked && names.length >= MAX_STOPS}
      aria-label={t(picked ? 'urban.remove' : 'urban.add') + ' · ' + spot.name}
      onClick={() => useAppStore.getState().set({
        ...(useAppStore.getState().cycleDetail?.poi?.urban === spot ? { cycleDetail: null, sheet: 'half' as const } : {}),
        urbanSelection: picked ? names.filter(n => n !== spot.name) : [...names, spot.name],
      })}>
      {t(picked ? 'urban.remove' : 'urban.add')}
    </Button>
  );
}

export function UrbanHour() {
  const { t } = useI18n();
  const names = useAppStore(s => s.urbanSelection);
  const home = useAppStore(s => s.places.find(p => p.kind === 'home'));
  const preference = useAppStore(s => s.preference);
  const rideType = useAppStore(s => s.rideType);
  const engineId = useAppStore(s => s.engine);
  const routing = useAppConfig().data?.routing;
  const engine = routing?.engines.some(e => e.id === engineId) ? engineId : routing?.defaultEngine;
  const [preview, setPreview] = useState<UrbanPlan | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef<AbortController | null>(null);
  useEffect(() => {
    setPreview(null);
    setError('');
    setBusy(false);
    return () => running.current?.abort();
  }, [names, home, preference, rideType, engine]);

  async function calculate() {
    if (!home?.position) return;
    running.current?.abort();
    const abort = new AbortController();
    running.current = abort;
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(90000)]);
    setBusy(true);
    setError('');
    setPreview(null);
    try {
      const plan = await planHour(home.position, names.map(n => urbanSpots.find(s => s.name === n)!), async waypoints => {
        try {
          return await routeRequest({ waypoints, roundTrip: true, rideType, preference, engine: engine ?? undefined }, signal);
        } catch (e) {
          if (e instanceof ApiError && e.code === 'no_route') return { candidates: [], warnings: [], provider: '', attribution: '' };
          throw e;
        }
      }, signal);
      if (abort.signal.aborted) return;
      if (plan) setPreview(plan);
      else setError(t('urban.noFit'));
    } catch (e) {
      if (!abort.signal.aborted) setError(apiErrorText(e, t));
    } finally {
      if (!abort.signal.aborted) setBusy(false);
    }
  }

  const stops = preview?.stops.map((s, i) => s.name + ' (' + preview.pauses[i] + ' min)') ?? [];
  const skipped = names.filter(n => !preview?.stops.some(s => s.name === n));
  function open() {
    if (!preview || !home?.position) return;
    const { route } = preview;
    const st = useAppStore.getState();
    const waypoints = [{ name: home.name ?? t('home.kind.home'), position: home.position }, ...preview.stops]
      .map(({ name, position }) => ({ id: newWaypointId(), name, position, autoName: false }));
    st.set({
      tab: 'planner', planEdit: false, sheet: 'half', plannerMode: 'auto', tripOpen: false,
      roundTrip: true, waypoints, manualLine: [], candidates: [route], selectedCandidateId: route.id,
      activeRoute: { ...routeOfCandidate(route, t), urbanHour: { riding: preview.riding, stops } },
      selectedSectionId: null, routeDirty: false, cycleDetail: null, selectedFeatureId: null,
      analysisOpen: false, loops: null, wantedVariant: null, fitResult: false,
    });
    const bounds = linesBounds([route.coordinates]);
    if (bounds) st.fitTo(bounds);
  }

  return (
    <Box sx={{ my: 1.5, p: 1.5, bgcolor: 'action.hover', borderRadius: 1 }} data-testid="urban-hour">
      <Typography variant="subtitle2">{t('urban.hour')} · {names.length}/{MAX_STOPS}</Typography>
      <Typography variant="body2">{t('urban.budget')}</Typography>
      {names.map(n => <Chip key={n} sx={{ mr: 0.5, mt: 1 }} label={n}
        onDelete={() => useAppStore.getState().set({ urbanSelection: names.filter(x => x !== n) })} />)}
      {!home?.position && <Typography variant="body2" sx={{ mt: 1 }}>{t('urban.needHome')}</Typography>}
      {busy ? <Button onClick={() => { running.current?.abort(); setBusy(false); }}>{t('urban.cancel')}</Button>
        : !preview && <Button fullWidth variant="contained" sx={{ mt: 1 }} data-testid="urban-calculate"
          disabled={!home?.position || !names.length} onClick={calculate}>{t('urban.calculate')}</Button>}
      {error && <Alert severity="warning">{error}</Alert>}
      {preview && <Box role="status" data-testid="urban-preview" sx={{ mt: 1 }}>
        <Typography variant="subtitle2">{fmtKm(preview.route.distance)} · {t('urban.time', { minutes: preview.riding })}</Typography>
        <Typography variant="body2">{[t('home.kind.home'), ...stops, t('home.kind.home')].join(' → ')}</Typography>
        {skipped.length > 0 && <Alert severity="warning">{t('urban.skipped', { names: skipped.join(', ') })}</Alert>}
        {preview.warnings.map((w, i) => <Alert key={i} severity="warning">{w}</Alert>)}
        <Button fullWidth variant="contained" sx={{ mt: 1 }} data-testid="urban-open" onClick={open}>{t('urban.open')}</Button>
      </Box>}
    </Box>
  );
}
