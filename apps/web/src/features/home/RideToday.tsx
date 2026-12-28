import { useState } from 'react';
import { Box, Button, ButtonBase, CircularProgress, MenuItem, Select, Slider, Typography } from '@mui/material';
import { sunset } from '@bce/geo';
import type { TFunction } from 'i18next';
import { useAppConfig } from '../../hooks/data';
import { useRoutePlanner } from '../../hooks/routePlanner';
import { useWeather } from '../../hooks/useWeather';
import { useI18n } from '../../i18n';
import { fmtDuration, fmtKm } from '../../services/format';
import { BRNO_CENTER } from '../../services/geometry';
import { loopStart } from '../../services/places';
import { LOOP_KM, LOOP_MINUTES, loopKm, loopMinutes, rideAdvice, type RideAdvice } from '../../services/rideDay';
import { useAppStore } from '../../store/useAppStore';
import { FONT, FONT_HEAD } from '../../theme';

const HEAD = { fontFamily: FONT_HEAD, fontWeight: 800, lineHeight: 1 } as const;

/** "Ano, do 17:00. Pak déšť." */
export function adviceText(a: RideAdvice, hour: (ms: number) => string, t: TFunction, dark = false): string {
  const trouble = a.trouble && t(`rideDay.trouble.${a.trouble}`);
  if (a.verdict === 'no') return t('rideDay.no', { trouble });
  const until = a.until ? t('rideDay.then', { hour: hour(a.until), trouble }) : null;
  if (a.verdict === 'later') return [t('rideDay.later', { from: hour(a.from!), trouble }), until].filter(Boolean).join(' ');
  return a.until ? t('rideDay.until', { hour: hour(a.until), trouble }) : t(dark ? 'rideDay.yesDark' : 'rideDay.yes');
}

/** A loop of any length. Time follows from the distance, so one slider shows both. */
function LoopSlider() {
  const { t } = useI18n();
  const { goLoop, locatingLoop } = useRoutePlanner();
  // starts from the last length used, here or in the planner
  const [km, setKm] = useState(() => Math.min(LOOP_KM.max, Math.max(LOOP_KM.min, useAppStore.getState().targetKm)));
  const both = (v: number) => `${fmtDuration(loopMinutes(v) * 60)} · ${v} km`;
  return (
    <Box data-testid="loop-slider" sx={{ px: 2, pb: 2 }}>
      <Typography variant="body2">{t('rideDay.length')} <Box component="b" data-testid="loop-value" sx={{ fontVariantNumeric: 'tabular-nums' }}>{both(km)}</Box></Typography>
      <Box sx={{ px: 1 }}>
        <Slider min={LOOP_KM.min} max={LOOP_KM.max} step={1} value={km} onChange={(_, v) => setKm(v as number)} aria-label={t('rideDay.lengthAria')} getAriaValueText={both} />
      </Box>
      <Button fullWidth variant="outlined" onClick={() => goLoop(km)} disabled={locatingLoop !== null} data-testid="loop-go" sx={{ minHeight: 48 }}>
        {locatingLoop === km ? <CircularProgress size={22} color="inherit" /> : t('rideDay.go')}
      </Button>
    </Box>
  );
}

/** Where the loop starts: my location, a place that has a position, or the map centre. */
function LoopFrom() {
  const { t } = useI18n();
  const places = useAppStore((s) => s.places);
  const from = useAppStore((s) => s.loopFrom);
  const set = useAppStore((s) => s.set);
  const start = loopStart(from, places);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, pt: 1, pb: 0.5 }}>
      <Typography component="h3" id="loop-from-label" color="text.secondary" sx={{ fontSize: 16, whiteSpace: 'nowrap' }}>{t('rideDay.loop')}</Typography>
      <Select
        variant="standard"
        disableUnderline
        value={typeof start === 'object' ? start.id : start}
        onChange={(e) => set({ loopFrom: e.target.value === 'here' ? null : e.target.value })}
        labelId="loop-from-label"
        data-testid="loop-from"
        sx={{ minWidth: 0, fontSize: 16, fontWeight: 700, '& .MuiSelect-select': { minHeight: 48, display: 'flex', alignItems: 'center', boxSizing: 'border-box' } }}
      >
        <MenuItem value="here" sx={{ minHeight: 48 }}>{t('home.dialog.here')}</MenuItem>
        {places.filter((p) => p.position).map((p) => <MenuItem key={p.id} value={p.id} sx={{ minHeight: 48 }}>{p.name ?? t(`home.kind.${p.kind}`)}</MenuItem>)}
        <MenuItem value="center" sx={{ minHeight: 48 }}>{t('home.dialog.mapCenter')}</MenuItem>
      </Select>
    </Box>
  );
}

/** Whether to ride today, and a loop for the time there is. */
export function RideToday() {
  const { t, lang } = useI18n();
  const { data: config } = useAppConfig();
  // the city, not the position of the user: the forecast is the same all over it
  const { data: weather } = useWeather(BRNO_CENTER);
  const { goLoop, locatingLoop } = useRoutePlanner();
  const now = Date.now();
  const advice = weather ? rideAdvice(weather.hours, now) : null;
  const hour = (ms: number) => new Date(ms).toLocaleTimeString(lang === 'cs' ? 'cs-CZ' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  const dark = sunset(advice?.day === 'tomorrow' ? new Date(now + 86_400_000) : new Date(now), BRNO_CENTER);
  const details = advice && [
    advice.temperature && (Math.round(advice.temperature[0]) === Math.round(advice.temperature[1]) ? `${Math.round(advice.temperature[0])}°` : t('rideDay.temperature', { a: Math.round(advice.temperature[0]), b: Math.round(advice.temperature[1]) })),
    advice.wind !== null && t('rideDay.wind', { v: Math.round(advice.wind) }),
    dark && (dark > now ? t('rideDay.sunset', { hour: hour(dark) }) : t('rideDay.dark')),
  ].filter(Boolean).join(' · ');
  if (!advice && !config?.routing.available) return null;
  return (
    <Box component="section" aria-label={t('rideDay.today')} data-testid="ride-today" sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
      {advice && (
        <Box sx={{ px: 2, pt: 1.5 }}>
          <Typography component="h2" color="text.secondary" sx={{ fontSize: 16 }}>{t(`rideDay.${advice.day}`)}</Typography>
          <Box data-testid="ride-advice" sx={{ ...HEAD, fontSize: 28, lineHeight: 1.05, mt: 0.25 }}>{adviceText(advice, hour, t, !!dark && dark <= now)}</Box>
          <Typography data-testid="ride-advice-details" sx={{ mt: 0.5, fontSize: 16, fontVariantNumeric: 'tabular-nums' }}>{details}</Typography>
        </Box>
      )}
      {config?.routing.available && (
        <>
          <LoopFrom />
          <Box sx={{ display: 'flex', gap: '2px', px: 2, pb: 1.5 }}>
            {LOOP_MINUTES.map((min) => {
              const km = loopKm(min);
              return (
                <ButtonBase
                  key={min}
                  onClick={() => goLoop(km)}
                  data-testid={`loop-${min}`}
                  sx={{ fontFamily: FONT, flex: 1, minHeight: 60, flexDirection: 'column', bgcolor: 'var(--bce-fill)', '&:hover': { bgcolor: 'action.hover' }, '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: 2 } }}
                >
                  {locatingLoop === km ? <CircularProgress size={22} color="inherit" /> : (
                    <>
                      <Box component="span" sx={{ ...HEAD, fontSize: 24 }}>{min} min</Box>
                      <Box component="span" sx={{ fontSize: 15 }}>{fmtKm(km * 1000).replace(/[.,]0/, '')}</Box>
                    </>
                  )}
                </ButtonBase>
              );
            })}
          </Box>
          <LoopSlider />
        </>
      )}
    </Box>
  );
}
