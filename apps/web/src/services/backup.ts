import { CATEGORY_ORDER, type LngLat, type RouteTurn } from '@bce/shared';
import { DEFAULT_MATCH_OPTIONS } from '@bce/geo';
import {
  DEFAULT_STAIR_FILTERS, MAX_SAVED_ROUTES, ROUTE_COLOR_MODES, SETTINGS_VERSION, migrateSettings, storedPart, useAppStore,
  type SavedRoute, type Settings, type Waypoint,
} from '../store/useAppStore';
import { MAX_PLACES, PLACE_KINDS, type MyPlace } from './places';

/**
 * My places, saved routes and settings as one JSON file, to keep or to load in another phone.
 * Made and read in the browser only: it contains the home address.
 */
const FORMAT = 'brno-cycle-explorer-backup';
const FORMAT_VERSION = 1;
export const MAX_BACKUP_BYTES = 25 * 1024 * 1024;

type Lang = 'cs' | 'en';
type Restorable = Partial<Omit<Settings, 'places' | 'savedRoutes'>>;
export interface Backup {
  savedAt: string | null;
  lang: Lang | null;
  /** Only places that have a position. */
  places: MyPlace[];
  routes: SavedRoute[];
  settings: Restorable;
}
export class BackupError extends Error {
  constructor(readonly code: 'not_backup' | 'newer') {
    super(code);
  }
}

export function backupText(lang: Lang, now = new Date()): string {
  // these two belong to the device, not to the person
  const { sidebarWidth: _w, sidebarOpen: _o, legendOpen: _l, trafficLegendOpen: _t, fullscreen: _f, ...data } = storedPart(useAppStore.getState());
  return JSON.stringify({ format: FORMAT, version: FORMAT_VERSION, settingsVersion: SETTINGS_VERSION, savedAt: now.toISOString(), lang, data });
}

/* The file may have been edited or damaged. Whatever does not fit is left out: a broken value kept in
   the browser would break the app on every start. */
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= 300;
const isPoint = (v: unknown): v is LngLat => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]) && Math.abs(v[0]) <= 180 && Math.abs(v[1]) <= 90;
const list = <T>(v: unknown, one: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(one).filter((x): x is T => x !== null) : []);
const allOf = <T>(v: unknown, ok: (x: unknown) => boolean): T[] | null => (Array.isArray(v) && v.every(ok) ? (v as T[]) : null);

const place = (v: unknown): MyPlace | null =>
  isObj(v) && isText(v.id) && v.id && isPoint(v.position) && PLACE_KINDS.includes(v.kind as MyPlace['kind'])
    ? { id: v.id, kind: v.kind as MyPlace['kind'], name: isText(v.name) && v.name ? v.name : null, position: v.position }
    : null;

const waypoint = (v: unknown): Waypoint | null =>
  isObj(v) && isText(v.id) && v.id && isText(v.name) && isPoint(v.position)
    ? { id: v.id, name: v.name, position: v.position, ...(v.autoName === true ? { autoName: true } : {}), ...(v.fromLocation === true ? { fromLocation: true } : {}), ...(v.spot === true ? { spot: true } : {}) }
    : null;

const TURNS: Record<RouteTurn['kind'], true> = {
  left: true, slight_left: true, sharp_left: true, keep_left: true, right: true, slight_right: true, sharp_right: true, keep_right: true, uturn: true, roundabout: true,
};

function route(v: unknown): SavedRoute | null {
  if (!isObj(v) || !isText(v.id) || !v.id || !isText(v.name) || !['gpx', 'calculated', 'manual'].includes(v.kind as string)) return null;
  const lines = allOf<LngLat[]>(v.lines, (l) => Array.isArray(l) && l.length > 1 && l.every(isPoint));
  if (!lines?.length) return null;
  const vertices = lines.reduce((n, l) => n + l.length, 0);
  return {
    id: v.id,
    name: v.name,
    savedAt: isText(v.savedAt) && !Number.isNaN(Date.parse(v.savedAt)) ? v.savedAt : new Date(0).toISOString(),
    kind: v.kind as SavedRoute['kind'],
    lines,
    waypoints: list(v.waypoints, waypoint),
    elevations: allOf(v.elevations, (e) => e === null || isNum(e)),
    ...(isNum(v.distance) && v.distance >= 0 ? { distance: v.distance } : {}),
    osm: allOf(v.osm, (o) => isObj(o) && isNum(o.from) && isNum(o.to) && isObj(o.tags) && Object.values(o.tags).every((x) => typeof x === 'string')),
    turns: allOf(v.turns, (t) => isObj(t) && Number.isInteger(t.i) && (t.i as number) >= 0 && (t.i as number) < vertices && Object.hasOwn(TURNS, t.kind as string) && (t.exit === undefined || isNum(t.exit))),
  };
}

type Check = (v: unknown) => boolean;
const flag: Check = (v) => typeof v === 'boolean';
const between = (a: number, b: number): Check => (v) => isNum(v) && v >= a && v <= b;
const oneOf = (...o: readonly string[]): Check => (v) => o.includes(v as string);
const textOrNull: Check = (v) => v === null || isText(v);
/** An object with some of the keys, each with a good value. */
const partOf = (keys: readonly string[], ok: Check): Check => (v) => isObj(v) && Object.entries(v).every(([k, x]) => keys.includes(k) && ok(x));

const SETTINGS: Record<Exclude<keyof Restorable, 'sidebarWidth' | 'sidebarOpen' | 'legendOpen' | 'trafficLegendOpen' | 'fullscreen'>, Check> = {
  basemapId: textOrNull,
  night: flag,
  visibleCategories: partOf(CATEGORY_ORDER, flag),
  infraOpacity: between(0, 1),
  overlayOpacity: between(0.15, 1),
  routeColorMode: oneOf(...ROUTE_COLOR_MODES),
  hillshade: flag,
  terrain3d: flag,
  showNoise: flag,
  showTraffic: flag,
  showInfra: flag,
  showCycleRoutes: flag,
  showCycleSurface: flag,
  showCyclePoi: flag,
  cyclePoiTypes: (v) => isObj(v) && Object.values(v).every(flag),
  showCycleSpots: flag,
  showCycleTrails: flag,
  matchOptions: partOf(Object.keys(DEFAULT_MATCH_OPTIONS), between(0, 100)),
  rideType: oneOf('leisure', 'urban', 'ebike', 'sport'),
  preference: oneOf('max_paths', 'min_roads', 'min_climb', 'shortest'),
  engine: (v) => v === null || v === 'brouter' || v === 'valhalla',
  targetKm: between(3, 150),
  stairFilters: (v) => isObj(v) && Object.entries(v).every(([k, x]) => Object.hasOwn(DEFAULT_STAIR_FILTERS, k) && (k === 'minSteps' ? isNum(x) : flag(x))),
  rideVoice: flag,
  rideSaver: flag,
};

export function parseBackup(text: string): Backup {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new BackupError('not_backup');
  }
  if (!isObj(file) || file.format !== FORMAT || !isNum(file.version) || !isNum(file.settingsVersion) || !isObj(file.data)) throw new BackupError('not_backup');
  if (file.version > FORMAT_VERSION || file.settingsVersion > SETTINGS_VERSION) throw new BackupError('newer');
  const data = migrateSettings(file.data, file.settingsVersion) as unknown as Obj;
  return {
    savedAt: isText(file.savedAt) && !Number.isNaN(Date.parse(file.savedAt)) ? file.savedAt : null,
    lang: file.lang === 'cs' || file.lang === 'en' ? file.lang : null,
    places: list(data.places, place),
    routes: list(data.savedRoutes, route),
    settings: Object.fromEntries(Object.entries(SETTINGS).filter(([k, ok]) => ok(data[k])).map(([k]) => [k, data[k]])) as Restorable,
  };
}

/**
 * The state after the backup is loaded. It adds to what is here: a place or route with the same id is
 * taken from the file, others stay. `left` counts what does not fit into the limits.
 */
export function mergeBackup(b: Backup, now: Settings) {
  const fromFile = new Map(b.places.map((p) => [p.id, p]));
  const places = [...now.places.map((p) => fromFile.get(p.id) ?? p), ...[...fromFile.values()].filter((p) => !now.places.some((x) => x.id === p.id))];
  const ids = new Set(b.routes.map((r) => r.id));
  const routes = [...b.routes, ...now.savedRoutes.filter((r) => !ids.has(r.id))].sort((x, y) => Date.parse(y.savedAt) - Date.parse(x.savedAt));
  const s = b.settings;
  return {
    state: {
      ...s,
      ...(s.visibleCategories ? { visibleCategories: { ...now.visibleCategories, ...s.visibleCategories } } : {}),
      ...(s.matchOptions ? { matchOptions: { ...now.matchOptions, ...s.matchOptions } } : {}),
      ...(s.stairFilters ? { stairFilters: { ...now.stairFilters, ...s.stairFilters } } : {}),
      places: places.slice(0, MAX_PLACES),
      savedRoutes: routes.slice(0, MAX_SAVED_ROUTES),
    },
    left: { places: Math.max(0, places.length - MAX_PLACES), routes: Math.max(0, routes.length - MAX_SAVED_ROUTES) },
  };
}

/** Loads the backup; when the browser has no room for it, everything stays as it was and it throws. */
export function restoreBackup(b: Backup) {
  const st = useAppStore.getState();
  const before = storedPart(st);
  try {
    st.set(mergeBackup(b, before).state);
  } catch (e) {
    try {
      st.set(before);
    } catch {
      // the old data is still stored; only this page would show the new one until a reload
    }
    throw e;
  }
}
