import { useState } from 'react';
import { Box, Button, ButtonBase, CircularProgress, Slider, Typography } from '@mui/material';
import { sunset } from '@bce/geo';
import type { TFunction } from 'i18next';
import { useAppConfig } from '../../hooks/data';
import { useRoutePlanner } from '../../hooks/routePlanner';
import { useWeather } from '../../hooks/useWeather';
import { useI18n } from '../../i18n';
import { fmtDuration, fmtKm } from '../../services/format';
import { BRNO_CENTER } from '../../services/geometry';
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

/** A loop of any length: time and kilometres are two views of one number, so one slider moves the other. */
function LoopSliders() {
  const { t } = useI18n();
  const { goLoop, locatingLoop } = useRoutePlanner();
  // starts from the last length used, here or in the planner
  const [loop, setLoop] = useState(() => {
    const km = Math.min(LOOP_KM.max, Math.max(LOOP_KM.min, useAppStore.getState().targetKm));
    return { km, min: loopMinutes(km) };
  });
  const time = fmtDuration(loop.min * 60);
  return (
    <Box data-testid="loop-sliders" sx={{ px: 2, pb: 2 }}>
      <Typography variant="body2" id="loop-time-label">{t('rideDay.time')} <b>{time}</b></Typography>
      <Box sx={{ px: 1 }}>
        <Slider min={loopMinutes(LOOP_KM.min)} max={loopMinutes(LOOP_KM.max)} step={1} shiftStep={15} value={loop.min} onChange={(_, v) => setLoop({ min: v as number, km: loopKm(v as number) })} aria-labelledby="loop-time-label" getAriaValueText={(v) => fmtDuration(v * 60)} data-testid="loop-time" />
      </Box>
      <Typography variant="body2" id="loop-km-label">{t('rideDay.distance')} <b>{loop.km} km</b></Typography>
      <Box sx={{ px: 1 }}>
        <Slider min={LOOP_KM.min} max={LOOP_KM.max} step={1} value={loop.km} onChange={(_, v) => setLoop({ km: v as number, min: loopMinutes(v as number) })} aria-labelledby="loop-km-label" getAriaValueText={(v) => `${v} km`} data-testid="loop-km" />
      </Box>
      <Button fullWidth variant="outlined" onClick={() => goLoop(loop.km)} disabled={locatingLoop !== null} data-testid="loop-go" sx={{ minHeight: 48 }}>
        {locatingLoop === loop.km ? <CircularProgress size={22} color="inherit" /> : t('rideDay.go')}
      </Button>
    </Box>
  );
}

/** Whether to ride today, and a loop from here for the time there is. */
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
          <Typography component="h3" color="text.secondary" sx={{ px: 2, pt: 1.5, pb: 0.75, fontSize: 16 }}>{t('rideDay.loop')}</Typography>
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
          <LoopSliders />
        </>
      )}
    </Box>
  );
}
