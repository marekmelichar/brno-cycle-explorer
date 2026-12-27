import { Fragment, useMemo, useState } from 'react';
import { Box, ButtonBase, CircularProgress, ClickAwayListener, Paper, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import ClearIcon from '@mui/icons-material/WbSunnyOutlined';
import NightIcon from '@mui/icons-material/BedtimeOutlined';
import CloudIcon from '@mui/icons-material/CloudOutlined';
import SnowIcon from '@mui/icons-material/AcUnit';
import StormIcon from '@mui/icons-material/BoltOutlined';
import ExpandIcon from '@mui/icons-material/ExpandMore';
import NavigationIcon from '@mui/icons-material/Navigation';
import { windExposure } from '@bce/geo';
import type { LngLat, WeatherDay, WeatherStep } from '@bce/shared';
import { useWeather } from '../../hooks/useWeather';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { fromTop } from '../../theme';
import { RainIcon, SleetIcon } from './weatherIcons';

/** Below this the wind hardly matters on a bike (≈ 7 km/h). */
const CALM_MS = 2;

const SIGNS = { storm: StormIcon, snow: SnowIcon, sleet: SleetIcon, rain: RainIcon, cloud: CloudIcon, night: NightIcon, sun: ClearIcon };

/** MET Norway symbol code → sign (the code family is enough; day/night matters only for a clear sky). */
export function weatherSign(symbol: string | null): keyof typeof SIGNS | null {
  if (!symbol) return null;
  if (symbol.includes('thunder')) return 'storm';
  if (symbol.includes('sleet')) return 'sleet';
  if (symbol.includes('snow')) return 'snow';
  if (symbol.includes('rain')) return 'rain';
  if (/cloudy|fog/.test(symbol)) return 'cloud';
  if (/^(fair|clearsky)/.test(symbol)) return symbol.endsWith('_night') ? 'night' : 'sun';
  return null;
}

function Sign({ symbol, size = 19 }: { symbol: string | null; size?: number }) {
  const sign = weatherSign(symbol);
  if (!sign) return null;
  const Icon = SIGNS[sign];
  return <Icon sx={{ fontSize: size, display: 'block' }} aria-hidden="true" />;
}

/** Arrow pointing where the wind blows TO (the way it pushes you). */
function WindArrow({ from, size = 14 }: { from: number; size?: number }) {
  return <NavigationIcon sx={{ fontSize: size, transform: `rotate(${(from + 180) % 360}deg)` }} aria-hidden="true" />;
}

const fmtTemp = (v: number | null) => (v === null ? '–' : `${Math.round(v)}°`);

const fmt1 = (v: number | null, locale: string) => (v === null ? '–' : v.toLocaleString(locale, { maximumFractionDigits: 1 }));

function HourRow({ step: h, locale }: { step: WeatherStep; locale: string }) {
  const rain = (h.precipitation ?? 0) > 0;
  return (
    <tr>
      <td>{new Date(h.time).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</td>
      <td aria-label={h.symbol ?? undefined}><Sign symbol={h.symbol} size={15} /></td>
      <td style={{ textAlign: 'right' }}>{fmtTemp(h.temperature)}</td>
      <td style={{ textAlign: 'right' }}>
        {h.windFrom !== null && <WindArrow from={h.windFrom} size={12} />} {fmt1(h.windSpeed, locale)}
      </td>
      <td style={{ textAlign: 'right', color: rain ? 'var(--bce-rain)' : undefined }}>{rain ? `${fmt1(h.precipitation, locale)} mm` : ''}</td>
    </tr>
  );
}

const HOUR_TABLE = { width: '100%', borderCollapse: 'collapse', fontSize: 12, fontVariantNumeric: 'tabular-nums', '& td': { py: 0.25 } } as const;

/** Outlook by days: what the weather is like at the time one rides. The nearest days open to show their hours. */
function Days({ days, locale }: { days: WeatherDay[]; locale: string }) {
  const { t } = useI18n();
  const [opened, setOpened] = useState<string | null>(null);
  const name = (date: string) => {
    const [y, m, d] = date.split('-').map(Number);
    const day = new Date(y, m - 1, d);
    return day.toDateString() === new Date().toDateString() ? t('weather.today') : day.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'numeric' });
  };
  const nf = (v: number) => v.toLocaleString(locale, { maximumFractionDigits: 1 });
  return (
    <>
      <Box component="table" data-testid="weather-days-table" sx={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, fontVariantNumeric: 'tabular-nums', '& td, & th': { py: 0.6, px: 0.25, textAlign: 'right', fontWeight: 400 }, '& tr + tr': { borderTop: '1px solid', borderColor: 'divider' }, '& th': { textAlign: 'left', whiteSpace: 'nowrap' } }}>
        <tbody>
          {days.map((d) => (
            <Fragment key={d.date}>
            <Box component="tr" onClick={d.hours && (() => setOpened(opened === d.date ? null : d.date))} sx={d.hours && { cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}>
              <th scope="row">
                {/* the click bubbles to the row */}
                {d.hours ? (
                  <ButtonBase aria-expanded={opened === d.date} aria-controls={`weather-${d.date}`} data-testid="weather-day" sx={{ font: 'inherit', fontWeight: 600, minHeight: { xs: 44, md: 30 }, justifyContent: 'flex-start', '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'secondary.main' } }}>
                    {name(d.date)}
                  </ButtonBase>
                ) : name(d.date)}
              </th>
              <td><Sign symbol={d.symbol} size={18} /></td>
              <td style={{ whiteSpace: 'nowrap' }}>{fmtTemp(d.low)} / <b>{fmtTemp(d.high)}</b></td>
              <td style={{ whiteSpace: 'nowrap' }}>{d.wind === null ? '–' : `${Math.round(d.wind)} m/s`}</td>
              <td style={{ whiteSpace: 'nowrap', minWidth: 56, color: 'var(--bce-rain)' }}>{(d.precipitation ?? 0) > 0 ? `${nf(d.precipitation!)} mm` : ''}</td>
              <Box component="td" sx={{ width: 22 }}>{d.hours && <ExpandIcon sx={{ fontSize: 20, display: 'block', ml: 'auto', transform: opened === d.date ? 'rotate(180deg)' : undefined }} aria-hidden="true" />}</Box>
            </Box>
            {d.hours && opened === d.date && (
              <tr id={`weather-${d.date}`} data-testid="weather-day-hours">
                <Box component="td" colSpan={6} sx={{ bgcolor: 'action.hover' }}>
                  <Box component="table" sx={{ ...HOUR_TABLE, '& tr + tr': { borderTop: 0 }, '& td': { py: '2px !important', px: '6px !important' }, '& td:first-of-type, & td:nth-of-type(2)': { textAlign: 'left' } }}>
                    <tbody>{d.hours.map((h) => <HourRow key={h.time} step={h} locale={locale} />)}</tbody>
                  </Box>
                </Box>
              </tr>
            )}
            </Fragment>
          ))}
        </tbody>
      </Box>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }}>{t('weather.daysNote')}</Typography>
    </>
  );
}

/**
 * Weather chip in the top-left corner of the map: now, and on click the next 24 hours or the days ahead, plus how much
 * of the active route goes into the wind. Location = the route start, otherwise the map centre
 * (on a ~5 km grid, so panning around town does not refetch).
 */
export function WeatherChip({ center }: { center: LngLat }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'hours' | 'days'>('hours');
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
  const km = (m: number) => (m / 1000).toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const ms = (v: number | null) => fmt1(v, locale);
  const days = q.data?.days ?? [];
  const byDays = view === 'days' && days.length > 1;
  const rainSoon = q.data?.hours.slice(0, 3).some((h) => (h.precipitation ?? 0) >= 0.2);

  return (
    <ClickAwayListener onClickAway={() => setOpen(false)}>
      <Box sx={{ position: 'absolute', top: fromTop(10), left: 10, zIndex: 3 }}>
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
          <Paper elevation={8} data-testid="weather-panel" sx={{ position: 'absolute', top: { xs: 50, md: 46 }, left: { xs: 0, md: 24 }, width: byDays ? 330 : 280, maxHeight: { xs: 'max(200px, calc(100dvh - var(--bce-sheet-height, 0px) - 70px))', md: 'min(480px, calc(100dvh - 70px))' }, overflow: 'auto', maxWidth: 'calc(100vw - 20px)', p: 1.5 }}>
            {days.length > 1 && (
              <ToggleButtonGroup exclusive fullWidth size="small" value={view} onChange={(_, v) => v && setView(v)} aria-label={t('weather.button')} sx={{ mb: 1.25, '& .MuiToggleButton-root': { minHeight: { xs: 44, md: 36 } } }}>
                <ToggleButton value="hours" data-testid="weather-hours">{t('weather.hours')}</ToggleButton>
                <ToggleButton value="days" data-testid="weather-days">{t('weather.days', { n: days.length })}</ToggleButton>
              </ToggleButtonGroup>
            )}
            {byDays ? <Days days={days} locale={locale} /> : <>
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
            <Box component="table" sx={HOUR_TABLE}>
              <tbody>
                {q.data.hours.map((h, i) => (
                  <Fragment key={h.time}>
                  {i > 0 && new Date(h.time).getHours() === 0 && (
                    <tr><th colSpan={5} scope="rowgroup" style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0 2px' }}>{new Date(h.time).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'numeric' })}</th></tr>
                  )}
                  <HourRow step={h} locale={locale} />
                  </Fragment>
                ))}
              </tbody>
            </Box>
            </>}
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
