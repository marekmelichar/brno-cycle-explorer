import { useMemo, useState } from 'react';
import { Box, ButtonBase, CircularProgress, ClickAwayListener, Paper, Typography } from '@mui/material';
import ClearIcon from '@mui/icons-material/WbSunnyOutlined';
import NightIcon from '@mui/icons-material/BedtimeOutlined';
import CloudIcon from '@mui/icons-material/CloudOutlined';
import RainIcon from '@mui/icons-material/UmbrellaOutlined';
import SnowIcon from '@mui/icons-material/AcUnit';
import StormIcon from '@mui/icons-material/BoltOutlined';
import NavigationIcon from '@mui/icons-material/Navigation';
import { windExposure } from '@bce/geo';
import type { LngLat, WeatherStep } from '@bce/shared';
import { useWeather } from '../../hooks/useWeather';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';

/** Below this the wind hardly matters on a bike (≈ 7 km/h). */
const CALM_MS = 2;

/** MET Norway symbol code → emoji (the code family is enough; day/night suffix only for clear sky). */
export function weatherEmoji(symbol: string | null): string {
  if (!symbol) return '·';
  const s = symbol.replace(/_(day|night|polartwilight)$/, '');
  const night = symbol.endsWith('_night');
  if (s.includes('thunder')) return '⛈️';
  if (s.includes('snow')) return '🌨️';
  if (s.includes('sleet')) return '🌨️';
  if (s.includes('rainshowers')) return '🌦️';
  if (s.includes('rain')) return '🌧️';
  if (s === 'fog') return '🌫️';
  if (s === 'cloudy') return '☁️';
  if (s === 'partlycloudy') return night ? '☁️' : '⛅';
  if (s === 'fair') return night ? '🌙' : '🌤️';
  if (s === 'clearsky') return night ? '🌙' : '☀️';
  return '·';
}

function Sign({ symbol, size = 19 }: { symbol: string | null; size?: number }) {
  const s = symbol ?? '';
  const Icon = s.includes('thunder') ? StormIcon : /snow|sleet/.test(s) ? SnowIcon : s.includes('rain') ? RainIcon : /cloudy|fog/.test(s) ? CloudIcon : s.endsWith('_night') ? NightIcon : ClearIcon;
  return <Icon sx={{ fontSize: size, display: 'block' }} aria-hidden="true" />;
}

/** Arrow pointing where the wind blows TO (the way it pushes you). */
function WindArrow({ from, size = 14 }: { from: number; size?: number }) {
  return <NavigationIcon sx={{ fontSize: size, transform: `rotate(${(from + 180) % 360}deg)` }} aria-hidden="true" />;
}

const fmtTemp = (v: number | null) => (v === null ? '–' : `${Math.round(v)}°`);

/**
 * Weather chip in the top-left corner of the map: now, and on click the next 12 hours plus how much
 * of the active route goes into the wind. Location = the route start, otherwise the map centre
 * (on a ~5 km grid, so panning around town does not refetch).
 */
export function WeatherChip({ center }: { center: LngLat }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const lines = useAppStore((s) => s.activeRoute?.lines ?? null);
  const at: LngLat = lines?.[0]?.[0] ?? center;
  const q = useWeather(at);
  const now: WeatherStep | undefined = q.data?.hours[0];
  const exposure = useMemo(
    () => (lines?.length && now?.windFrom != null && (now.windSpeed ?? 0) >= CALM_MS ? windExposure(lines, now.windFrom) : null),
    [lines, now?.windFrom, now?.windSpeed],
  );
  if (q.isError && !q.data) return null;

  const locale = lang === 'cs' ? 'cs-CZ' : 'en-GB';
  const hour = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const km = (m: number) => (m / 1000).toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const ms = (v: number | null) => (v === null ? '–' : v.toLocaleString(locale, { maximumFractionDigits: 1 }));
  const rainSoon = q.data?.hours.slice(0, 3).some((h) => (h.precipitation ?? 0) >= 0.2);

  return (
    <ClickAwayListener onClickAway={() => setOpen(false)}>
      <Box sx={{ position: 'absolute', top: 10, left: 10, zIndex: 3 }}>
        <ButtonBase
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={t('weather.button')}
          title={t('weather.button')}
          data-testid="weather-chip"
          sx={{
            height: { xs: 44, md: 40 },
            px: 1.25,
            gap: 0.75,
            borderRadius: '2px',
            bgcolor: 'background.paper',
            color: 'text.primary',
            boxShadow: '0 0 0 1px var(--bce-edge)',
            fontSize: 14,
            fontFamily: 'fontFamily',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {q.isPending || !now ? (
            <CircularProgress size={14} />
          ) : (
            <>
              <Sign symbol={now.symbol} />
              <b>{fmtTemp(now.temperature)}</b>
              {now.windFrom !== null && <WindArrow from={now.windFrom} />}
              <span>{ms(now.windSpeed)} m/s</span>
              {rainSoon && (
                <Box component="span" sx={{ color: 'info.main', fontWeight: 600 }}>
                  <RainIcon sx={{ fontSize: 17, display: 'block' }} />
                </Box>
              )}
            </>
          )}
        </ButtonBase>
        {open && q.data && (
          <Paper elevation={8} data-testid="weather-panel" sx={{ position: 'absolute', top: { xs: 50, md: 46 }, left: 0, width: 280, maxWidth: 'calc(100vw - 20px)', p: 1.5 }}>
            <Typography variant="subtitle2" gutterBottom>
              {t('weather.title')}
            </Typography>
            {exposure ? (
              <Box data-testid="weather-route" sx={{ mb: 1 }}>
                <Typography variant="caption" component="div" sx={{ fontWeight: 600 }}>
                  {t('weather.routeTitle', { speed: ms(now!.windSpeed) })}
                </Typography>
                <Typography variant="caption" component="div" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {t('weather.routeSplit', { head: km(exposure.head), cross: km(exposure.cross), tail: km(exposure.tail) })}
                </Typography>
              </Box>
            ) : lines?.length ? (
              <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>
                {t('weather.calm')}
              </Typography>
            ) : null}
            <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontVariantNumeric: 'tabular-nums', '& td': { py: 0.25 } }}>
              <tbody>
                {q.data.hours.slice(0, 12).map((h) => (
                  <tr key={h.time}>
                    <td>{hour(h.time)}</td>
                    <td aria-label={h.symbol ?? undefined}><Sign symbol={h.symbol} size={15} /></td>
                    <td style={{ textAlign: 'right' }}>{fmtTemp(h.temperature)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {h.windFrom !== null && <WindArrow from={h.windFrom} size={12} />} {ms(h.windSpeed)}
                    </td>
                    <td style={{ textAlign: 'right', color: (h.precipitation ?? 0) > 0 ? 'var(--bce-rain)' : undefined }}>
                      {(h.precipitation ?? 0) > 0 ? `${ms(h.precipitation)} mm` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Box>
            <Typography
              variant="caption"
              color="text.secondary"
              component="div"
              sx={{ mt: 1, fontSize: 10.5, '& a': { color: 'inherit' } }}
              dangerouslySetInnerHTML={{ __html: q.data.attribution }}
            />
          </Paper>
        )}
      </Box>
    </ClickAwayListener>
  );
}
