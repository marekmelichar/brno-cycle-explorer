import { AppState, PermissionsAndroid, Platform } from 'react-native';
import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import * as TaskManager from 'expo-task-manager';
import { currentLog, newLog, openLastLog, write } from './log';
import { metres } from './report';

// expo-speech on Android takes only a bare language: with a region it silently speaks the phone's language
const CZECH = Platform.OS === 'android' ? 'cs' : 'cs-CZ';

const TASK = 'ride';
const SAY_EVERY_MS = 60_000;

let startedAt = 0;
let said = 0;
let before: [number, number] | null = null;
const text = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * An iPhone mutes the app's sound when it is locked or silent, unless the app asks to play like a music player.
 * expo-audio is left out of the Android build (package.json), so it must not be loaded there.
 */
async function letVoicePlayLocked() {
  if (Platform.OS !== 'ios') return;
  try {
    const { setAudioModeAsync } = await import('expo-audio');
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'mixWithOthers' });
  } catch (e) {
    write({ t: Date.now(), e: 'error', error: `audio: ${text(e)}` });
  }
}

/** Called with every position: timers do not run reliably with the display off. */
function everyMinute(now: number) {
  const n = Math.floor((now - startedAt) / SAY_EVERY_MS);
  if (!startedAt || n <= said) return;
  said = n;
  write({ t: now, e: 'say', n });
  Speech.speak(`Minuta ${n}`, {
    language: CZECH,
    onDone: () => write({ t: Date.now(), e: 'said', n }),
    onError: (e) => write({ t: Date.now(), e: 'sayFailed', n, error: text(e) }),
  });
  Battery.getBatteryLevelAsync().then((battery) => write({ t: Date.now(), e: 'battery', battery }), () => undefined);
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  await ready;
  const t = Date.now();
  if (error) return write({ t, e: 'error', error: error.message });
  for (const { coords, timestamp } of data.locations) {
    const p: [number, number] = [coords.longitude, coords.latitude];
    write({ t, e: 'fix', at: Math.round(timestamp), accuracy: coords.accuracy, speed: coords.speed, step: before && Math.round(metres(before, p) * 10) / 10 });
    before = p;
  }
  everyMinute(t);
});

export const isRecording = () => Location.hasStartedLocationUpdatesAsync(TASK);

/** The last recording is read once per start of the app; one still running goes on in the same file. */
export const ready: Promise<void> = (async () => {
  openLastLog();
  if (!(await isRecording().catch(() => false))) return;
  startedAt = currentLog()[0]?.t ?? Date.now();
  said = Math.floor((Date.now() - startedAt) / SAY_EVERY_MS);
  write({ t: Date.now(), e: 'restart' });
  await letVoicePlayLocked();
})().catch(() => undefined);

AppState.addEventListener('change', (state) => {
  if (startedAt) write({ t: Date.now(), e: 'app', state });
});

function deviceName() {
  if (Platform.OS !== 'android') return `${Platform.OS} ${Platform.Version}`;
  const { Brand, Model, Release } = Platform.constants;
  return `${Brand} ${Model}, Android ${Release}`;
}

/** Null when it runs, otherwise what is missing. */
export async function start(): Promise<string | null> {
  await ready;
  if (!(await Location.requestForegroundPermissionsAsync()).granted) return 'Bez povolení polohy není co zkoušet. Povol ji v nastavení telefonu.';
  // the ride is recorded without it as well, only the notification is not seen
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS!);
  const [power, optimized] = await Promise.all([Battery.getPowerStateAsync(), Battery.isBatteryOptimizationEnabledAsync()]);
  newLog();
  startedAt = Date.now();
  said = 0;
  before = null;
  write({ t: startedAt, e: 'start', device: deviceName(), battery: power.batteryLevel, saving: power.lowPowerMode, optimized });
  await letVoicePlayLocked();
  try {
    await Location.startLocationUpdatesAsync(TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      timeInterval: 2000,
      distanceInterval: 0,
      activityType: Location.ActivityType.Fitness,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: { notificationTitle: 'Probíhá zkušební jízda', notificationBody: 'Poloha se zaznamenává i se zhasnutým displejem.', notificationColor: '#d3122d' },
    });
  } catch (e) {
    startedAt = 0;
    write({ t: Date.now(), e: 'error', error: text(e) });
    return `Záznam nejde spustit: ${text(e)}`;
  }
  return null;
}

export async function stop() {
  await Location.stopLocationUpdatesAsync(TASK);
  await Speech.stop();
  write({ t: Date.now(), e: 'stop', battery: await Battery.getBatteryLevelAsync() });
  startedAt = 0;
}
