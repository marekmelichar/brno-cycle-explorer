import { rideTime } from './places';
import type { WeatherStep } from '@bce/shared';

/** What spoils a ride, the worst first. The limits are a rule of thumb for an everyday rider. */
export type Trouble = 'storm' | 'snow' | 'rain' | 'frost' | 'wind';
const RAIN_MM = 0.3;
const WIND_MS = 9;
const FROST_C = -3;

export function troubleOf(h: WeatherStep): Trouble | null {
  const s = h.symbol ?? '';
  if (s.includes('thunder')) return 'storm';
  if (s.includes('snow') || s.includes('sleet')) return 'snow';
  if ((h.precipitation ?? 0) >= RAIN_MM) return 'rain';
  if (h.temperature !== null && h.temperature <= FROST_C) return 'frost';
  return (h.windSpeed ?? 0) >= WIND_MS ? 'wind' : null;
}

/** Hours of the day worth riding; from the evening on, the advice is for tomorrow. */
const FIRST_HOUR = 6;
const LAST_HOUR = 21;
const EVENING = 20;
const HOUR_MS = 3_600_000;

export interface RideAdvice {
  day: 'today' | 'tomorrow';
  /** yes = at once (tomorrow: from the morning), later = wait for `from`, no = nothing longer than an hour. */
  verdict: 'yes' | 'later' | 'no';
  from: number | null;
  /** When it gets worse; null = good until the evening. */
  until: number | null;
  /** What comes after `until`, or what is wrong until `from` / all day. */
  trouble: Trouble | null;
  /** Lowest and highest temperature and the strongest wind of the recommended time (or of the day). */
  temperature: [number, number] | null;
  wind: number | null;
}

/** Whether to go for a ride, from the hourly forecast; null when it has nothing for the day. */
export function rideAdvice(hours: WeatherStep[], now: number): RideAdvice | null {
  const date = new Date(now);
  const tomorrow = date.getHours() >= EVENING;
  if (tomorrow) date.setDate(date.getDate() + 1);
  const list = hours.filter((h) => {
    const t = new Date(h.time);
    // the running hour counts as well
    return t.toDateString() === date.toDateString() && t.getHours() >= FIRST_HOUR && t.getHours() < LAST_HOUR && t.getTime() > now - HOUR_MS;
  });
  if (!list.length || list.every((h) => h.temperature === null && h.precipitation === null)) return null;
  const troubles = list.map(troubleOf);
  let a = -1;
  let b = -1;
  for (let i = 0; i < list.length; i++) {
    if (troubles[i]) continue;
    let j = i;
    while (j < list.length && !troubles[j]) j++;
    // right now even an hour is something; to wait, or to plan for, at least two
    if (j - i >= 2 || (i === 0 && !tomorrow)) {
      [a, b] = [i, j];
      break;
    }
    i = j;
  }
  const span = a < 0 ? list : list.slice(a, b);
  const temps = span.map((h) => h.temperature).filter((v): v is number => v !== null);
  const winds = span.map((h) => h.windSpeed).filter((v): v is number => v !== null);
  const order: Trouble[] = ['storm', 'snow', 'rain', 'frost', 'wind'];
  const worst = (l: Array<Trouble | null>) => order.find((o) => l.includes(o)) ?? null;
  return {
    day: tomorrow ? 'tomorrow' : 'today',
    verdict: a < 0 ? 'no' : a === 0 ? 'yes' : 'later',
    from: a > 0 ? Date.parse(list[a].time) : null,
    until: a >= 0 && b < list.length ? Date.parse(list[b].time) : null,
    trouble: a < 0 ? worst(troubles) : a > 0 ? worst(troubles.slice(0, a)) : troubles[b] ?? null,
    temperature: temps.length ? [Math.min(...temps), Math.max(...temps)] : null,
    wind: winds.length ? Math.max(...winds) : null,
  };
}

/** Loops offered on the first screen, by riding time. */
export const LOOP_MINUTES = [30, 60, 90];
/** Lengths of a loop the planner offers. */
export const LOOP_KM = { min: 5, max: 100 };
export const loopKm = (minutes: number) => Math.round((minutes * 60) / rideTime(1000));
export const loopMinutes = (km: number) => Math.round(rideTime(km * 1000) / 60);
