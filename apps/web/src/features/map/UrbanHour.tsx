import { useWeather } from '../../hooks/useWeather';
import { BRNO_CENTER } from '../../services/geometry';
import { budgets, conditions, meetsLimit, surprise, type PersonalSpots } from './urbanChoice';
import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, FormControlLabel, Switch, Typography } from '@mui/material';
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

export function UrbanHour({ pool, limit, personal, remember }: {
  pool: UrbanSpot[]; limit: number; personal: PersonalSpots; remember: (names: string[]) => void;
}) {
  const budget = useAppStore(s => s.urbanBudget);
  const setBudget = (urbanBudget: number) => useAppStore.getState().set({ urbanBudget });
  const strict = useAppStore(s => s.urbanStrict);
  const setStrict = (urbanStrict: boolean) => useAppStore.getState().set({ urbanStrict });
  const [automatic, setAutomatic] = useState(false);
  const [previous, setPrevious] = useState<string[]>([]);
  const config = useAppConfig().data;
  const forecast = useWeather(BRNO_CENTER, !!config?.weather.available);
  const weather = conditions(forecast.data?.hours ?? [], Date.now(), budget);
  const { t } = useI18n();
  const names = useAppStore(s => s.urbanSelection);
  const home = useAppStore(s => s.places.find(p => p.kind === 'home'));
  const preference = useAppStore(s => s.preference);
  const rideType = useAppStore(s => s.rideType);
  const engineId = useAppStore(s => s.engine);
  const routing = config?.routing;
  const manual = [...urbanSpots, ...personal.custom].filter(s => names.includes(s.name) && meetsLimit(s, limit));
  const incompatible = manual.length !== names.length;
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
  }, [names, home, preference, rideType, engine, pool, strict, budget, weather]);

  async function calculate(auto: boolean) {
    if (!home?.position) return;
    running.current?.abort();
    setAutomatic(auto);
    setPreview(null);
    const chosen = auto ? surprise(pool, home.position, budget, weather, personal, previous) : manual;
    if (auto) setPrevious(chosen.map(s => s.name));
    if (!chosen.length) {
      setError(t(weather === 'unsafe' && auto ? 'urban.unsafe' : 'urban.empty'));
      return;
    }
    const abort = new AbortController();
    running.current = abort;
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(90000)]);
    setBusy(true);
    setError('');
    setPreview(null);
    try {
      const plan = await planHour(home.position, chosen, async waypoints => {
        try {
          return await routeRequest({ waypoints, roundTrip: true, rideType, preference, engine: strict ? 'brouter' : engine ?? undefined, strictPaved: strict }, signal);
        } catch (e) {
          if (e instanceof ApiError && e.code === 'no_route') return { candidates: [], warnings: [], provider: '', attribution: '' };
          throw e;
        }
      }, signal, budget, strict);
      if (abort.signal.aborted) return;
      if (plan) {
        setPreview(plan);
        if (auto) setPrevious(plan.stops.map(s => s.name));
      } else setError(t(strict ? 'urban.noPaved' : 'urban.noFit'));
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
    remember(preview.stops.map(s => s.name));
    const st = useAppStore.getState();
    const waypoints = [{ name: home.name ?? t('home.kind.home'), position: home.position }, ...preview.stops]
      .map(({ name, position }) => ({ id: newWaypointId(), name, position, autoName: false }));
    st.set({
      tab: 'planner', planEdit: false, sheet: 'half', plannerMode: 'auto', tripOpen: false,
      roundTrip: true, waypoints, manualLine: [], candidates: [route], selectedCandidateId: route.id,
      activeRoute: { ...routeOfCandidate(route, t), strictPaved: preview.strict, urbanHour: { budget: preview.budget, riding: preview.riding, stops } },
      selectedSectionId: null, routeDirty: false, cycleDetail: null, selectedFeatureId: null,
      analysisOpen: false, loops: null, wantedVariant: null, fitResult: false,
    });
    const bounds = linesBounds([route.coordinates]);
    if (bounds) st.fitTo(bounds);
  }

  return (
    <Box sx={{ my: 1.5, p: 1.5, bgcolor: 'action.hover', borderRadius: 1 }} data-testid="urban-hour">
      <Typography variant="subtitle2">{t('urban.hour', { minutes: budget })} · {automatic && preview ? preview.stops.length : names.length}/{MAX_STOPS}</Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, my: 1 }}>
        {budgets.map(n => <Chip key={n} label={n + ' min'} color={budget === n ? 'primary' : 'default'}
          aria-pressed={budget === n} onClick={() => setBudget(n)} />)}
      </Box>
      <Typography variant="body2">{t('urban.budget')}</Typography>
      <FormControlLabel control={<Switch data-testid="urban-strict" checked={strict}
        onChange={e => setStrict(e.target.checked)} />} label={t('urban.strict')} />
      {strict && <Typography component="p" variant="caption">{t('urban.strictInfo')}</Typography>}
      <Typography variant="caption" component="p">{weather === 'unknown' ? t('urban.unknownWeather') : t(`urban.${weather}`)}</Typography>
      {incompatible && <Alert severity="warning">{t('urban.incompatible')}</Alert>}
      {!(automatic && preview) && names.map(n => <Chip key={n} sx={{ mr: 0.5, mt: 1 }} label={n}
        onDelete={() => useAppStore.getState().set({ urbanSelection: names.filter(x => x !== n) })} />)}
      {!home?.position && <Typography variant="body2" sx={{ mt: 1 }}>{t('urban.needHome')}</Typography>}
      {!busy && <Button data-testid="urban-surprise" variant="contained" fullWidth sx={{ mt: 1 }}
        onClick={() => calculate(true)} disabled={!home?.position || weather === 'unsafe' || !pool.length}>
        {t('urban.surprise')}
      </Button>}
      {busy ? <Button onClick={() => { running.current?.abort(); setBusy(false); }}>{t('urban.cancel')}</Button>
        : (!preview || automatic) && <Button fullWidth variant="outlined" sx={{ mt: 1 }} data-testid="urban-calculate"
          disabled={!home?.position || !names.length || incompatible} onClick={() => calculate(false)}>{t('urban.calculate', { minutes: budget })}</Button>}
      {!busy && home?.position && !names.length && <Typography variant="body2" sx={{ mt: 1 }} data-testid="urban-need-spot">
        {t('urban.needSpot')}
      </Typography>}
      {error && <Alert severity="warning">{error}</Alert>}
      {preview && <Box role="status" data-testid="urban-preview" sx={{ mt: 1 }}>
        {automatic && <Typography variant="subtitle2">{t('urban.auto')}</Typography>}
        {preview.strict && <Typography variant="caption">{t('urban.verified')}</Typography>}
        <Typography variant="subtitle2">{fmtKm(preview.route.distance)} · {t('urban.time', { minutes: preview.riding })}</Typography>
        <Typography variant="body2">{[t('home.kind.home'), ...stops, t('home.kind.home')].join(' → ')}</Typography>
        {!automatic && skipped.length > 0 && <Alert severity="warning">{t('urban.skipped', { names: skipped.join(', ') })}</Alert>}
        {preview.warnings.map((w, i) => <Alert key={i} severity="warning">{w}</Alert>)}
        <Button fullWidth variant="contained" sx={{ mt: 1 }} data-testid="urban-open" onClick={open}>{t('urban.open')}</Button>
      </Box>}
    </Box>
  );
}
