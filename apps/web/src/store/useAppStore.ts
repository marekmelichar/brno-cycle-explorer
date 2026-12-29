import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  CATEGORIES,
  CATEGORY_ORDER,
  type InfraCategory,
  type LngLat,
  type RideType,
  type RoutePreference,
  type RouteCandidate,
  type OsmInterval,
  type Stair,
  RouteTurn, MAX_VIA, SHARE_MAX_WAYPOINTS } from '@bce/shared';
import { cheapestInsert, haversine, DEFAULT_MATCH_OPTIONS, type GpxWarning, type MatchOptions, type TrackPoint } from '@bce/geo';

import { DEFAULT_PLACES, MAX_PLACES, toFavorites, type MyPlace } from '../services/places';
import type { Ride } from '../services/ride';
import type { CycleDetail, CyclePoiType } from '../features/map/cycleLayers';

/** map = "where to" (home), planner = the route, menu = map and tools; the rest are tools opened from the menu. */
export type SidebarTab = 'map' | 'planner' | 'menu' | 'gpx' | 'stairs' | 'rides';

export interface StairFilters {
  minSteps: number;
  /** Hide indoor, underground, covered and private stairs. */
  outdoorOnly: boolean;
  /** Hide stairs tagged bicycle=no. */
  hideNoBicycle: boolean;
}
export const DEFAULT_STAIR_FILTERS: StairFilters = { minSteps: 0, outdoorOnly: true, hideNoBicycle: false };
export type PlannerMode = 'auto' | 'manual';

export interface Waypoint {
  id: string;
  position: LngLat;
  name: string;
  /** True while the name is automatic ("Bod N" or a looked-up street); false once the user typed one. */
  autoName?: boolean;
  /** Placed from the device location ("My location"): a new location replaces it instead of adding a point. */
  fromLocation?: boolean;
  /** A place to pass (pump track, stairs, pub…): a loop with a start and only such places keeps its chosen length. */
  spot?: boolean;
}

/** The route currently analysed and shown on the map. `kind` tells its provenance. */
export interface ActiveRoute {
  kind: 'gpx' | 'calculated' | 'manual';
  name: string;
  lines: LngLat[][];
  /** Elevation per vertex for GPX, or engine samples for calculated routes */
  elevations: Array<number | null> | null;
  meta?: Record<string, string | number>;
  /** OSM way tags along a calculated route (BRouter), as engine-distance intervals. */
  osm?: OsmInterval[] | null;
  /** Route length as measured by the engine, to align OSM intervals with the analysis. */
  engineDistance?: number;
  turns?: RouteTurn[] | null;
  /** Language-neutral id of the variant, to calculate the same kind of route again. */
  variantCode?: string;
  strictPaved?: boolean;
  urbanHour?: { budget: number; riding: number; stops: string[] };
}

/** All of them live in localStorage (about 5 MB). */
export const MAX_SAVED_ROUTES = 10;
export interface SavedRoute {
  id: string;
  name: string;
  savedAt: string;
  kind: ActiveRoute['kind'];
  lines: LngLat[][];
  waypoints: Waypoint[];
  /** Missing for routes saved before the home screen existed. */
  elevations?: Array<number | null> | null;
  distance?: number;
  /** Way tags for the surface on the route screen; missing for older routes and other engines. */
  osm?: OsmInterval[] | null;
  turns?: RouteTurn[] | null;
}

export interface GpxInfo {
  fileName: string;
  name: string | null;
  segments: TrackPoint[][];
  warnings: GpxWarning[];
  stats: { rawPointCount: number; validPointCount: number; invalidPointCount: number; segmentCount: number; elevationCoverage: number };
}

/** cars = by how much it has to do with cars, smart = by matched infrastructure, simple = one colour, slope = gradient in the direction of travel, noise = traffic noise band. */
export const ROUTE_COLOR_MODES = ['cars', 'smart', 'simple', 'slope', 'noise'] as const;
export type RouteColorMode = (typeof ROUTE_COLOR_MODES)[number];

interface State {
  tab: SidebarTab;
  /** Where the back button of the menu leads. */
  menuFrom: { tab: SidebarTab; trip: boolean };
  basemapId: string | null;
  /** Night sheet: dark interface and, for basemaps that have one, the night map. */
  night: boolean;
  visibleCategories: Record<InfraCategory, boolean>;
  infraOpacity: number;
  /** Opacity multiplier for ALL overlay lines (route, infrastructure, highlights): 0.15–1, set by the map slider. */
  overlayOpacity: number;
  /** How the analysed route is drawn: coloured by matched infrastructure, or one plain colour. */
  routeColorMode: RouteColorMode;
  /** Relief shading under the streets (needs terrain tiles in the server config). */
  hillshade: boolean;
  /** 3D terrain with a tilted camera. */
  terrain3d: boolean;
  /** Traffic noise map (Lden 2022) under the streets. */
  showNoise: boolean;
  /** Live traffic layer (jams, accidents, closures); polls only while on. */
  showTraffic: boolean;
  /** OSM cycling overlay: marked routes, surface of ways, stops for cyclists. */
  showCycleRoutes: boolean;
  showCycleSurface: boolean;
  showCyclePoi: boolean;
  /** Pump tracks, dirt parks and skateparks. */
  showCycleSpots: boolean;
  /** Trails coloured by difficulty. */
  showCycleTrails: boolean;
  /** Filter of stops; a missing type counts as shown. */
  cyclePoiTypes: Partial<Record<CyclePoiType, boolean>>;
  /** Clicked place of the cycling overlay. */
  urbanStrict: boolean;
  urbanBudget: number;
  urbanSelection: string[];
  cycleDetail: CycleDetail | null;
  showInfra: boolean;
  selectedFeatureId: number | null;
  hoverFeatureId: number | null;
  matchOptions: MatchOptions;

  gpx: GpxInfo | null;
  activeRoute: ActiveRoute | null;
  selectedSectionId: number | null;
  analysisOpen: boolean;
  /** The route screen covers the current panel. */
  tripOpen: boolean;
  /** Place chosen on the route screen, metres from the start. */
  tripAt: number | null;
  /** A ride in progress over the route screen; null when not riding. */
  ride: Ride | null;
  /** The ride opened in the diary (tab rides); null = the list. */
  rideOpen: string | null;
  /** Turns are announced aloud. */
  rideVoice: boolean;
  /** Black screen between turns. */
  rideSaver: boolean;
  /** The screen is black right now: the map under it rests. */
  rideDark: boolean;
  /** The app covers the bars of the phone (where the browser can do it). */
  fullscreen: boolean;

  /** The user is changing the plan: points and options are shown, taps on the map add points. */
  planEdit: boolean;
  /** Numbers and sections of the planned route are unfolded. */
  planDetails: boolean;
  plannerMode: PlannerMode;
  waypoints: Waypoint[];
  manualLine: LngLat[];
  roundTrip: boolean;
  rideType: RideType;
  preference: RoutePreference;
  /** Routing engine chosen in the planner (null = server default). */
  engine: string | null;
  /** Desired loop length (km) for round trips planned from a single start. */
  targetKm: number;
  /** Where a loop from the home screen starts: null = my location, 'center' = the map centre, or the id of a place. Not kept: every visit starts from my location. */
  loopFrom: string | null;
  /** Waypoints or route options changed since the last calculation: the planner recalculates automatically. */
  routeDirty: boolean;
  candidates: RouteCandidate[];
  /** Loops come one by one: `coming` = some are shown and the rest is being calculated, `done` = that was all, `kept` = the same, but the user had chosen before. */
  loops: 'coming' | 'done' | 'kept' | null;
  selectedCandidateId: string | null;
  /** Variant chosen in an opened link, until the route is calculated; only for the plan with that start point. */
  wantedVariant: { id: string; startId: string } | null;
  savedRoutes: SavedRoute[];
  /** The user's own destinations; stored in this browser only. */
  places: MyPlace[];

  stairFilters: StairFilters;
  stairSort: 'size' | 'distance';
  /** Reference point for "nearest" sorting (device location or map centre). */
  stairOrigin: { position: LngLat; fromLocation: boolean; spotName?: string } | null;
  selectedStairId: string | null;
  /** Fallback stairs collected from the map tiles while Overpass data is unavailable. */
  tileStairs: Stair[];

  fitRequest: { bounds: [number, number, number, number]; at: number } | null;
  /** Show the whole result of the next calculation, even an automatic one (a plan opened from a link). */
  fitResult: boolean;
  settingsOpen: boolean;
  /** Phone bottom sheet height. */
  sheet: 'peek' | 'half' | 'full';
  /** Desktop side panel width (px), set by dragging its edge. */
  sidebarWidth: number;
  /** Desktop only; on phones the sheet has its own positions. */
  sidebarOpen: boolean;
  /** Legend on the map (the menu has one, too). */
  legendOpen: boolean;
  /** Legend of the live traffic is unfolded. */
  trafficLegendOpen: boolean;
  sourcesOpen: boolean;

  set: (p: Partial<State>) => void;
  setTab: (t: SidebarTab) => void;
  openTrip: () => void;
  openPlanner: (edit: boolean) => void;
  openMenu: () => void;
  /** One step up: tool → menu → where the menu was opened, route → home. */
  back: () => void;
  reverseWaypoints: () => void;
  toggleCategory: (c: InfraCategory) => void;
  setAllCategories: (v: boolean) => void;
  addWaypoint: (p: LngLat, name?: string) => void;
  /** Puts a place on the way where it adds the least; nothing without a start or over the limits. */
  addSpot: (p: LngLat, name: string) => void;
  /** Sets the start to the device location: replaces an earlier location start, otherwise inserts a new first point. Returns its id. */
  setLocationStart: (p: LngLat, name: string) => string;
  moveWaypoint: (id: string, p: LngLat) => void;
  removeWaypoint: (id: string) => void;
  reorderWaypoint: (from: number, to: number) => void;
  clearPlanner: () => void;
  fitTo: (bounds: [number, number, number, number]) => void;
  saveRoute: (r: SavedRoute) => void;
  deleteSavedRoute: (id: string) => void;
  /** Adds the place, or replaces the one with the same id. */
  savePlace: (p: MyPlace) => void;
  /** Removes a favourite; home and work only lose their position and name. */
  deletePlace: (id: string) => void;
  resetSettings: () => void;
}

/** A clean map: marked cycle routes and nothing else. */
const LAYER_DEFAULTS = {
  showInfra: false,
  showCycleRoutes: true,
  showCycleSurface: false,
  showCyclePoi: false,
  showCycleSpots: false,
  showCycleTrails: false,
  showNoise: false,
  showTraffic: false,
  hillshade: false,
  terrain3d: false,
};
/** Lines half see-through: the photos and streets under them stay readable. */
const OPACITY_DEFAULTS = { infraOpacity: 0.5, overlayOpacity: 0.5 };
const defaultVisible = Object.fromEntries(CATEGORY_ORDER.map((c) => [c, CATEGORIES[c].defaultVisible])) as Record<InfraCategory, boolean>;
let wpCounter = 0;
export const newWaypointId = () => `wp-${Date.now().toString(36)}-${wpCounter++}`;

type PlanState = Pick<State, 'waypoints' | 'roundTrip' | 'plannerMode' | 'planEdit'>;
/** Enough points for the router. */
export const canRoute = (s: Pick<State, 'waypoints' | 'roundTrip'>) => s.waypoints.length >= 2 || (s.roundTrip && s.waypoints.length === 1);
/** A loop of the chosen length: one start, everything else are only places to pass. */
export const isLoopPlan = (s: Pick<State, 'waypoints' | 'roundTrip'>) => s.roundTrip && s.waypoints.length > 0 && s.waypoints.slice(1).every((w) => w.spot);
/** The last point is where the ride ends, not just a place on a loop. */
export const hasEnd = (s: Pick<State, 'waypoints' | 'roundTrip'>) => s.waypoints.length > 1 && !(s.roundTrip && s.waypoints[s.waypoints.length - 1].spot);
export const canAddSpot = (s: Pick<State, 'waypoints' | 'plannerMode'>) =>
  s.plannerMode === 'auto' && s.waypoints.length > 0 && s.waypoints.length < SHARE_MAX_WAYPOINTS && s.waypoints.filter((w) => w.spot).length < MAX_VIA;
/** The planner shows the points and options instead of the result. */
/** Colours actually used: only a calculated route knows its streets, any other is coloured by the city records. */
export const routeColorModeOf = (s: Pick<State, 'routeColorMode' | 'activeRoute'>): RouteColorMode =>
  s.routeColorMode === 'cars' && s.activeRoute?.kind !== 'calculated' ? 'smart' : s.routeColorMode;
export const isEditingPlan = (s: PlanState) => s.planEdit || s.plannerMode === 'manual' || !canRoute(s);
/** A tap on the map adds a point. Never while only looking at a finished route: a stray tap would change it. */
export const isAddingPoints = (s: PlanState & Pick<State, 'tab' | 'tripOpen'>) => s.tab === 'planner' && !s.tripOpen && isEditingPlan(s);

/** Raise it with a new step in `migrateSettings`; a backup file remembers it too. */
export const SETTINGS_VERSION = 11;
// v2 changed the default matching tolerance – drop old matching options, keep the rest.
// v4 turned relief shading off by default (saved values were mostly the old default) and
// removed the direction animation (its saved flag is dropped).
// v5 added the OSM cycling overlay, off by default.
// v6: the topo sheet became the default basemap; relief shading is part of it, so it is on again.
// v7 added my places (home, work, climbing wall), empty until the user sets them, and made
// night the default (a saved false was mostly just the old default).
// v8: a planned route is coloured by its exposure to cars; a saved 'smart' was the old default.
// v9: relief shading is off by default again; a saved true was mostly just the old default.
// v10: aerial photos with nothing but the marked cycle routes became the default. Everybody gets it once;
// from then on the layers (now with the city one, not saved before) and the basemap are remembered.
// v11: my places are home, work and favourites; lines are half see-through unless the user chose otherwise.
export const migrateSettings = (persisted: unknown, version: number) =>
  ({
    ...(persisted as object),
    ...(version < 2 ? { matchOptions: undefined } : {}),
    ...(version < 5 ? { cyclePoiTypes: {} } : {}),
    ...(version < 10 ? { ...LAYER_DEFAULTS, basemapId: null } : {}),
    ...(version < 7 ? { places: DEFAULT_PLACES, night: true } : {}),
    ...(version < 8 && (persisted as Partial<State>)?.routeColorMode === 'smart' ? { routeColorMode: 'cars' as const } : {}),
    ...(version >= 7 && version < 11 ? { places: toFavorites((persisted as Partial<State>)?.places) } : {}),
    ...(version < 11 && ((persisted as Partial<State>)?.infraOpacity ?? 0.9) === 0.9 ? { infraOpacity: OPACITY_DEFAULTS.infraOpacity } : {}),
    ...(version < 11 && ((persisted as Partial<State>)?.overlayOpacity ?? 1) === 1 ? { overlayOpacity: OPACITY_DEFAULTS.overlayOpacity } : {}),
    routeFlow: undefined,
    seeThrough: undefined,
  }) as unknown as State;

/** What is kept in this browser; the backup file is made of it. */
export const storedPart = (s: State) => ({
  basemapId: s.basemapId,
  night: s.night,
  visibleCategories: s.visibleCategories,
  infraOpacity: s.infraOpacity,
  overlayOpacity: s.overlayOpacity,
  routeColorMode: s.routeColorMode,
  hillshade: s.hillshade,
  terrain3d: s.terrain3d,
  showNoise: s.showNoise,
  showTraffic: s.showTraffic,
  showInfra: s.showInfra,
  showCycleRoutes: s.showCycleRoutes,
  showCycleSurface: s.showCycleSurface,
  showCyclePoi: s.showCyclePoi,
  cyclePoiTypes: s.cyclePoiTypes,
  showCycleSpots: s.showCycleSpots,
  showCycleTrails: s.showCycleTrails,
  matchOptions: s.matchOptions,
  rideType: s.rideType,
  preference: s.preference,
  engine: s.engine,
  targetKm: s.targetKm,
  savedRoutes: s.savedRoutes,
  places: s.places,
  stairFilters: s.stairFilters,
  sidebarWidth: s.sidebarWidth,
  sidebarOpen: s.sidebarOpen,
  legendOpen: s.legendOpen,
  trafficLegendOpen: s.trafficLegendOpen,
  rideVoice: s.rideVoice,
  rideSaver: s.rideSaver,
  fullscreen: s.fullscreen,
});
export type Settings = ReturnType<typeof storedPart>;

export const useAppStore = create<State>()(
  persist(
    (set) => ({
      tab: 'map',
      menuFrom: { tab: 'map', trip: false },
      basemapId: null,
      night: true,
      visibleCategories: defaultVisible,
      ...OPACITY_DEFAULTS,
      routeColorMode: 'cars',
      ...LAYER_DEFAULTS,
      cyclePoiTypes: {},
      urbanStrict: false,
      urbanBudget: 60,
      urbanSelection: [],
      cycleDetail: null,
      selectedFeatureId: null,
      hoverFeatureId: null,
      matchOptions: DEFAULT_MATCH_OPTIONS,
      gpx: null,
      activeRoute: null,
      selectedSectionId: null,
      analysisOpen: true,
      tripOpen: false,
      tripAt: null,
      ride: null,
      rideOpen: null,
      rideVoice: true,
      rideSaver: false,
      rideDark: false,
      fullscreen: false,
      wantedVariant: null,
      planEdit: false,
      planDetails: false,
      plannerMode: 'auto',
      waypoints: [],
      manualLine: [],
      roundTrip: false,
      rideType: 'ebike',
      preference: 'max_paths',
      engine: null,
      targetKm: 25,
      loopFrom: null,
      routeDirty: false,
      candidates: [],
      loops: null,
      selectedCandidateId: null,
      savedRoutes: [],
      places: DEFAULT_PLACES,
      stairFilters: DEFAULT_STAIR_FILTERS,
      stairSort: 'size',
      stairOrigin: null,
      selectedStairId: null,
      tileStairs: [],
      fitRequest: null,
      fitResult: false,
      settingsOpen: false,
      sheet: 'half',
      sidebarWidth: 400,
      sidebarOpen: true,
      legendOpen: false,
      trafficLegendOpen: true,
      sourcesOpen: false,

      set: (p) => set(p),
      setTab: (tab) => set({ tab, tripOpen: false }),
      openTrip: () => set({ tripOpen: true, tripAt: null, ride: null, selectedSectionId: null, sheet: 'half' }),
      openPlanner: (planEdit) => set({ tab: 'planner', tripOpen: false, planEdit }),
      openMenu: () => set((s) => (s.tab === 'menu' ? {} : { tab: 'menu', menuFrom: { tab: s.tab, trip: s.tripOpen }, tripOpen: false, sheet: 'half' })),
      back: () =>
        set((s) => {
          if (s.tab === 'rides') return s.rideOpen ? { rideOpen: null } : { tab: 'map' };
          if (s.tab === 'planner') return { tab: 'map', planEdit: false };
          if (s.tab === 'menu') return { tab: s.menuFrom.tab, tripOpen: s.menuFrom.trip && !!s.activeRoute };
          // from a tool to the menu; the menu must not lead back to the same tool
          if (s.tab !== 'map') return { tab: 'menu', ...(s.menuFrom.tab === 'map' || s.menuFrom.tab === 'planner' ? {} : { menuFrom: { tab: 'map' as const, trip: false } }) };
          return {};
        }),
      reverseWaypoints: () => set((s) => ({ waypoints: [...s.waypoints].reverse(), candidates: [], selectedCandidateId: null, routeDirty: true })),
      toggleCategory: (c) => set((s) => ({ visibleCategories: { ...s.visibleCategories, [c]: !s.visibleCategories[c] } })),
      setAllCategories: (v) =>
        set({ visibleCategories: Object.fromEntries(CATEGORY_ORDER.map((c) => [c, c === 'not_infrastructure' ? false : v])) as Record<InfraCategory, boolean> }),
      addWaypoint: (p, name) =>
        set((s) => {
          const waypoints = [...s.waypoints, { id: newWaypointId(), position: p, name: name ?? `Bod ${s.waypoints.length + 1}`, autoName: name === undefined }];
          // the point that completes the plan ends editing: the next thing to see is the route
          const complete = !canRoute(s) && canRoute({ waypoints, roundTrip: s.roundTrip });
          return { waypoints, candidates: [], selectedCandidateId: null, routeDirty: true, ...(complete ? { planEdit: false } : {}) };
        }),
      addSpot: (p, name) =>
        set((s) => {
          if (!canAddSpot(s)) return {};
          const path = s.waypoints.map((w) => w.position);
          const last = s.waypoints[s.waypoints.length - 1];
          const { index: best, extra } = cheapestInsert(s.roundTrip ? [...path, path[0]] : path, p);
          // the end is not set yet: the ride may also go on from the last place
          const index = !s.roundTrip && last.spot && haversine(last.position, p) < extra ? path.length : best;
          const waypoints = [...s.waypoints];
          waypoints.splice(index, 0, { id: newWaypointId(), position: p, name, autoName: false, spot: true });
          // choosing goes on: the first place must not close the editor
          return { waypoints, planEdit: isEditingPlan(s), candidates: [], selectedCandidateId: null, routeDirty: true };
        }),
      setLocationStart: (p, name) => {
        const id = newWaypointId();
        set((s) => {
          const wp: Waypoint = { id, position: p, name, autoName: true, fromLocation: true };
          const rest = s.waypoints[0]?.fromLocation ? s.waypoints.slice(1) : s.waypoints;
          return { waypoints: [wp, ...rest], candidates: [], selectedCandidateId: null, routeDirty: true };
        });
        return id;
      },
      moveWaypoint: (id, p) =>
        set((s) => ({ waypoints: s.waypoints.map((w) => (w.id === id ? { ...w, position: p } : w)), candidates: [], selectedCandidateId: null, routeDirty: true })),
      removeWaypoint: (id) => set((s) => ({ waypoints: s.waypoints.filter((w) => w.id !== id), candidates: [], selectedCandidateId: null, routeDirty: true })),
      reorderWaypoint: (from, to) =>
        set((s) => {
          if (to < 0 || to >= s.waypoints.length) return {};
          const w = [...s.waypoints];
          const [m] = w.splice(from, 1);
          w.splice(to, 0, m);
          return { waypoints: w, candidates: [], selectedCandidateId: null, routeDirty: true };
        }),
      clearPlanner: () =>
        set((s) => ({
          waypoints: [],
          manualLine: [],
          candidates: [],
          selectedCandidateId: null,
          routeDirty: false,
          tripOpen: false,
          activeRoute: s.activeRoute && s.activeRoute.kind !== 'gpx' ? null : s.activeRoute,
          selectedSectionId: null,
        })),
      fitTo: (bounds) => set({ fitRequest: { bounds, at: Date.now() } }),
      saveRoute: (r) => set((s) => ({ savedRoutes: [r, ...s.savedRoutes.filter((x) => x.id !== r.id)].slice(0, MAX_SAVED_ROUTES) })),
      deleteSavedRoute: (id) => set((s) => ({ savedRoutes: s.savedRoutes.filter((x) => x.id !== id) })),
      savePlace: (p) =>
        set((s) => ({ places: s.places.some((x) => x.id === p.id) ? s.places.map((x) => (x.id === p.id ? p : x)) : [...s.places, p].slice(0, MAX_PLACES) })),
      deletePlace: (id) =>
        set((s) => {
          const main = DEFAULT_PLACES.find((d) => d.id === id);
          return { places: main ? s.places.map((x) => (x.id === id ? main : x)) : s.places.filter((x) => x.id !== id) };
        }),
      resetSettings: () => set({ matchOptions: DEFAULT_MATCH_OPTIONS, visibleCategories: defaultVisible, ...OPACITY_DEFAULTS, ...LAYER_DEFAULTS, basemapId: null }),
    }),
    {
      name: 'bce-settings-v1',
      version: SETTINGS_VERSION,
      migrate: migrateSettings,
      partialize: storedPart,
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>;
        return {
          ...current,
          ...p,
          visibleCategories: { ...current.visibleCategories, ...(p.visibleCategories ?? {}) },
          matchOptions: { ...current.matchOptions, ...(p.matchOptions ?? {}) },
          stairFilters: { ...current.stairFilters, ...(p.stairFilters ?? {}) },
        };
      },
    },
  ),
);
