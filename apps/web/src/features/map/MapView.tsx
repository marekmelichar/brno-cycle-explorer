import { fromTop } from '../../theme';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, { type Map as MlMap, type MapGeoJSONFeature, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Alert, Box, Button, CircularProgress, Paper, Typography } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import { CATEGORIES, CATEGORY_ORDER, UNMATCHED_COLOR, categoryLabel, type InfraCategory } from '@bce/shared';
import { useActiveAnalysis, useAppConfig, useInfrastructure } from '../../hooks/data';
import { hasEnd, isAddingPoints, routeColorModeOf, useAppStore } from '../../store/useAppStore';
import { BRNO_CENTER, linesBounds } from '../../services/geometry';
import { ROUTE_CLASS_LAYER } from './mapLayers';
import { glyphRequest } from './mapFont';
import { useRouteExposure } from '../../hooks/useRouteExposure';
import { useRouteSlope } from '../../hooks/useRouteSlope';
import { useRouteNoise } from '../../hooks/useRouteNoise';
import { useTraffic } from '../../hooks/useTraffic';
import { LegendStack, NoiseMapLegend, RouteNoiseLegend, SlopeLegend, TrafficLegend, trafficLabel } from './MapLegends';
import { WeatherChip } from './WeatherChip';
import { PLACE_PATHS } from '../home/PlaceIcon';
import { useRoutePlanner } from '../../hooks/routePlanner';
import { routeDestination } from '../../services/places';
import { BLANK_STYLE, EMPTY_FC, INFRA_HOVER_DIM, INFRA_LAYER_IDS, INFRA_SELECT_DIM, ROUTE_LAYER_IDS, ROUTE_VEIL_LAYER, routeEnd, STAIRS_LAYER_IDS, addOverlays, infraLayerId, infraCasingOpacity, INFRA_MIN_ZOOM, MINOR_ZOOM, setSourceData, type OverlayData } from './mapLayers';
import { HILLSHADE_LAYER, NOISE_LAYER, NOISE_MIN_ZOOM, TERRAIN_PITCH, TRAFFIC_INCIDENTS_LAYER, TRAFFIC_INCIDENTS_SOURCE, TRAFFIC_JAMS_LAYER, TRAFFIC_JAMS_SOURCE, addNoiseLayer, addTerrainLayers, addTrafficIncidentLayer, addTrafficJamLayer, lineHalo, styleForBasemap, terrainSpec } from './basemapStyle';
import { CYCLE_SOURCE, applyCycleLayers, cycleLinesAt, cyclePoiAt, retryCycleTiles } from './cycleLayers';
import { CycleInspector } from './CycleInspector';
import { CycleHint } from './CycleHint';
import { CycleNotice } from './CycleNotice';
import { resolveBasemap } from './basemaps';
import { MenuButton } from './MenuButton';
import { nearestOnRoute, samplePoints, stairsFromTiles, type TileStepFeature } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { useStairs, useStepsLabel } from '../../hooks/useStairs';
import { setMapHandle } from '../../services/mapHandle';
import { FeatureInspector } from './FeatureInspector';
import { sectionLabel } from '../../services/osm';
import i18n, { currentLang, useI18n } from '../../i18n';
import { nameWaypoint } from '../../services/waypointNames';
import { useTripOpen } from '../../hooks/useTrip';
import { useRiding } from '../../hooks/useRide';
import { RideOnMap } from '../ride/RideOnMap';
import { VariantsOnMap } from './VariantsOnMap';
import { MY_RIDES_LAYER, TrackOnMap } from '../rides/TrackOnMap';
import { TripOnMap } from '../trip/TripOnMap';
import { LegendCard } from './LegendCard';
import { RouteColorButton, SIMPLE_ROUTE_COLOR } from './RouteColorButton';

const formatGrade = (g: number) => `${g > 0 ? '+' : ''}${g.toLocaleString(currentLang() === 'cs' ? 'cs-CZ' : 'en-GB', { maximumFractionDigits: 1 })} %`;

type StyleStatus = { status: 'idle' | 'loading' | 'ready' | 'error'; message?: string };

const STYLE_TIMEOUT_MS = 15000;
/** Zoom cap when fitting to one point: about 2 km across on a phone, so you can still see where you are. */
const SINGLE_POINT_ZOOM = 15;

/** Desktop: height of the legends in the bottom-left corner (they are wide), so a fitted route stays above them
 * (with room for the attribution and the analysis bar that opens under the map). */
/** Texts of the MapLibre buttons, which are English by default. */
function controlTexts() {
  return {
    'NavigationControl.ZoomIn': i18n.t('map.zoomIn'),
    'NavigationControl.ZoomOut': i18n.t('map.zoomOut'),
    'NavigationControl.ResetBearing': i18n.t('map.resetBearing'),
    'GeolocateControl.FindMyLocation': i18n.t('map.findMe'),
    'GeolocateControl.LocationNotAvailable': i18n.t('map.noLocation'),
    'AttributionControl.ToggleAttribution': i18n.t('map.attribution'),
  };
}
const CONTROL_BUTTONS = { 'zoom-in': 'zoomIn', 'zoom-out': 'zoomOut', compass: 'resetBearing', geolocate: 'findMe', 'attrib-button': 'attribution' };

function legendClearance(): number {
  const stack = document.querySelector('[data-testid="legend-stack"]')?.getBoundingClientRect();
  return Math.min(Math.max(60, (stack?.height ?? 0) + 120), window.innerHeight * 0.45);
}

async function fetchStyle(url: string): Promise<StyleSpecification> {
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(STYLE_TIMEOUT_MS) });
  } catch (e) {
    const timeout = (e as Error)?.name === 'TimeoutError';
    throw new Error(timeout ? i18n.t('map.styleTimeout') : i18n.t('map.styleBlocked'));
  }
  if (!res.ok) throw new Error(i18n.t('map.styleHttp', { status: res.status }));
  const json = (await res.json().catch(() => null)) as StyleSpecification | null;
  if (!json || json.version !== 8 || !json.sources || !Array.isArray(json.layers)) {
    throw new Error(i18n.t('map.styleInvalid'));
  }
  return json;
}

export function MapView() {
  const { t, lang } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const places = useAppStore((s) => s.places);
  const { goTo, selectCandidate } = useRoutePlanner();
  /** Infrastructure feature under the pointer; the focused one is hover ?? selected. */
  const hoverRef = useRef<number | null>(null);
  const focusRef = useRef<number | null>(null);
  const tileErrorsRef = useRef({ errors: 0, loaded: 0 });
  const [styleStatus, setStyleStatus] = useState<StyleStatus>({ status: 'idle' });
  const [tileWarning, setTileWarning] = useState(false);
  /** Tiles of the cycling overlay do not load (the rest of the map is not affected). */
  const [cycleFailed, setCycleFailed] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{ x: number; y: number; label: string } | null>(null);
  const [mapReady, setMapReady] = useState(false);
  /** Bumped on every style load: layers added at runtime have to be set up again. */
  const [styleGen, setStyleGen] = useState(0);

  const { data: config, error: configError, refetch: refetchConfig } = useAppConfig();
  const { data: infra } = useInfrastructure();
  // the diary shows what was ridden, not the plan
  const planShown = useAppStore((s) => s.tab !== 'rides' || s.tripOpen);
  const planAnalysis = useActiveAnalysis();
  const analysis = planShown ? planAnalysis : null;
  const activeRoute = useAppStore((s) => s.activeRoute);

  const basemapId = useAppStore((s) => s.basemapId);
  const night = useAppStore((s) => s.night);
  const visible = useAppStore((s) => s.visibleCategories);
  const showInfra = useAppStore((s) => s.showInfra);
  const opacity = useAppStore((s) => s.infraOpacity);
  const overlayOpacity = useAppStore((s) => s.overlayOpacity);
  const routeColorMode = useAppStore(routeColorModeOf);
  const exposure = useRouteExposure();
  const slope = useRouteSlope();
  const noise = useRouteNoise();
  const showNoise = useAppStore((s) => s.showNoise);
  const showTraffic = useAppStore((s) => s.showTraffic);
  const traffic = useTraffic();
  const showCycleRoutes = useAppStore((s) => s.showCycleRoutes);
  const showCycleSurface = useAppStore((s) => s.showCycleSurface);
  const showCyclePoi = useAppStore((s) => s.showCyclePoi);
  const cyclePoiTypes = useAppStore((s) => s.cyclePoiTypes);
  const showCycleSpots = useAppStore((s) => s.showCycleSpots);
  const showCycleTrails = useAppStore((s) => s.showCycleTrails);
  const [zoom, setZoom] = useState(12.3);
  /** Map centre on a ~5 km grid (weather location): changes rarely, so panning does not re-render. */
  const [weatherAt, setWeatherAt] = useState<LngLat>(BRNO_CENTER as LngLat);
  const hillshade = useAppStore((s) => s.hillshade);
  const terrain3d = useAppStore((s) => s.terrain3d);
  const selectedFeatureId = useAppStore((s) => s.selectedFeatureId);
  const selectedSectionId = useAppStore((s) => s.selectedSectionId);
  const waypoints = useAppStore((s) => s.waypoints);
  const roundTrip = useAppStore((s) => s.roundTrip);
  const manualLine = useAppStore((s) => s.manualLine);
  const candidates = useAppStore((s) => s.candidates);
  const selectedCandidateId = useAppStore((s) => s.selectedCandidateId);
  const fitRequest = useAppStore((s) => s.fitRequest);
  const tab = useAppStore((s) => s.tab);
  const plannerMode = useAppStore((s) => s.plannerMode);
  const adding = useAppStore(isAddingPoints);
  const tripOpen = useTripOpen();
  const riding = useRiding();
  const saving = useAppStore((s) => !!s.ride && s.rideSaver);
  const stairsView = useStairs();
  const selectedStairId = useAppStore((s) => s.selectedStairId);
  const stepsLabel = useStepsLabel();

  const basemap = useMemo(() => {
    if (!config) return null;
    return resolveBasemap(config.basemaps, basemapId, config.defaultBasemap, night);
  }, [config, basemapId, night]);

  // ---------- overlay data (kept in a ref so it can be re-applied after style changes) ----------
  const overlay = useMemo<OverlayData>(() => {
    const route: GeoJSON.FeatureCollection = analysis
      ? {
          type: 'FeatureCollection',
          features: analysis.sections.map((s) => ({
            type: 'Feature',
            id: s.id,
            properties: { sectionId: s.id, category: s.category ?? 'unmatched', color: s.category ? CATEGORIES[s.category].color : UNMATCHED_COLOR, label: sectionLabel(activeRoute, analysis, s) },
            geometry: { type: 'LineString', coordinates: s.coordinates },
          })),
        }
      : EMPTY_FC;
    const sel = analysis?.sections.find((s) => s.id === selectedSectionId);
    const selStair = tab === 'stairs' ? stairsView.all.find((s) => s.id === selectedStairId) : undefined;
    return {
      stairs:
        tab === 'stairs'
          ? {
              type: 'FeatureCollection',
              features: stairsView.list.flatMap(({ stair }) =>
                stair.lines.map((line) => ({
                  type: 'Feature' as const,
                  properties: { id: stair.id, label: [stair.name, stepsLabel(stair) ?? i18n.t('stairs.stepsUnknown')].filter(Boolean).join(' · ') },
                  geometry: { type: 'LineString' as const, coordinates: line },
                })),
              ),
            }
          : EMPTY_FC,
      selectedStair: selStair
        ? {
            type: 'FeatureCollection',
            features: [
              ...selStair.lines.map((line) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: line } })),
              ...(selStair.top ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: selStair.top } }] : []),
            ],
          }
        : EMPTY_FC,
      infra: (infra?.data as unknown as GeoJSON.FeatureCollection) ?? EMPTY_FC,
      route,
      candidates: {
        type: 'FeatureCollection',
        features: (planShown ? candidates : [])
          .filter((c) => c.id !== selectedCandidateId)
          .map((c) => ({ type: 'Feature', properties: { id: c.id }, geometry: { type: 'LineString', coordinates: c.coordinates } })),
      },
      manual: {
        type: 'FeatureCollection',
        features: [
          ...(planShown && manualLine.length >= 2 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: manualLine } }] : []),
          ...(planShown ? manualLine : []).map((c) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: c } })),
        ],
      },
      selectedSection: sel ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: sel.coordinates } }] } : EMPTY_FC,
      routeClasses: !planShown
        ? EMPTY_FC
        : exposure ?? (routeColorMode === 'slope' && slope.data ? slope.data.features : routeColorMode === 'noise' && noise.data ? noise.data.features : EMPTY_FC),
      routeStart:
        analysis && analysis.sections.length
          ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: analysis.sections[0].coordinates[0] } }] }
          : EMPTY_FC,
      routeEnd: analysis ? routeEnd(analysis.sections.map((s) => s.coordinates)) : EMPTY_FC,
    };
  }, [analysis, planShown, activeRoute, infra, candidates, selectedCandidateId, manualLine, selectedSectionId, lang, tab, stairsView.list, stairsView.all, selectedStairId, stepsLabel, routeColorMode, exposure, slope.data, noise.data]);
  const basemapRef = useRef(basemap);
  basemapRef.current = basemap;
  const terrainRef = useRef(config?.terrain ?? null);
  terrainRef.current = config?.terrain ?? null;
  const noiseCfgRef = useRef(config?.noise ?? null);
  noiseCfgRef.current = config?.noise ?? null;
  const trafficCfgRef = useRef(config?.traffic ?? null);
  trafficCfgRef.current = config?.traffic ?? null;
  const cycleCfgRef = useRef(config?.cycle ?? null);
  cycleCfgRef.current = config?.cycle ?? null;
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;

  const applyLayerState = useCallback(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer(infraLayerId('separated_path'))) return;
    const s = useAppStore.getState();
    // overlayOpacity (map slider) scales the layers so roads and their names show through the lines.
    // Dark casings fade faster (k²), otherwise they would hide the roads even at low opacity.
    // The route and its variants do not fade: they are what the user asked for.
    const k = s.overlayOpacity;
    // a planned route or the ways already ridden are what one looks at: the city network steps back to a hint
    const background = s.activeRoute && (s.tab === 'planner' || s.tripOpen || s.tab === 'map') || s.tab === 'rides' ? 0.5 : 1;
    const dark = !!basemapRef.current?.dark;
    map.setPaintProperty(ROUTE_VEIL_LAYER, 'background-color', lineHalo(basemapRef.current) ?? (dark ? '#14171a' : '#f8f7f3'));
    // while riding the streets around matter more: a thinner veil
    map.setPaintProperty(ROUTE_VEIL_LAYER, 'background-opacity', background === 1 ? 0 : s.ride ? 0.4 : 0.5);
    const infraOpacity = s.infraOpacity * k * background;
    // While one line is in focus (hover/selection) the others step back; the focus layer redraws it.
    const dim = focusRef.current === null ? 1 : hoverRef.current !== null ? INFRA_HOVER_DIM : INFRA_SELECT_DIM;
    for (const c of CATEGORY_ORDER) {
      const id = infraLayerId(c);
      map.setLayoutProperty(id, 'visibility', s.showInfra && s.visibleCategories[c] ? 'visible' : 'none');
      map.setPaintProperty(id, 'line-opacity', infraOpacity * dim * (INFRA_MIN_ZOOM[c] === MINOR_ZOOM ? 0.65 : 1));
    }
    map.setLayoutProperty('bce-infra-focus', 'visibility', s.showInfra ? 'visible' : 'none');
    map.setPaintProperty('bce-infra-focus', 'line-opacity', ['case', ['boolean', ['feature-state', 'focus'], false], infraOpacity, 0]);
    map.setPaintProperty('bce-route-casing', 'line-opacity', 0.9);
    // Cars / slope / noise mode: coloured runs replace the infrastructure colours (until they are computed,
    // the route stays in its infrastructure colours rather than disappearing).
    const mode = routeColorModeOf(s);
    // The route screen draws one plain line, like its profile, unless slope or noise was chosen.
    // A ride keeps the colours of the plan.
    const infraMode = mode === 'cars' || mode === 'smart';
    const simple = mode === 'simple' || (infraMode && s.tripOpen && !s.ride && !!s.activeRoute);
    const classOn = !simple && mode !== 'smart' && !!map.getSource('bce-route-class') && overlayRef.current.routeClasses.features.length > 0;
    map.setLayoutProperty('bce-route-matched', 'visibility', classOn ? 'none' : 'visible');
    map.setLayoutProperty('bce-route-unmatched', 'visibility', classOn ? 'none' : 'visible');
    map.setLayoutProperty(ROUTE_CLASS_LAYER, 'visibility', classOn ? 'visible' : 'none');
    if (map.getLayer(NOISE_LAYER)) map.setLayoutProperty(NOISE_LAYER, 'visibility', s.showNoise ? 'visible' : 'none');
    for (const id of [TRAFFIC_JAMS_LAYER, TRAFFIC_INCIDENTS_LAYER]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', s.showTraffic ? 'visible' : 'none');
    applyCycleLayers(map, cycleCfgRef.current, !!basemapRef.current?.dark, { routes: s.showCycleRoutes, surface: s.showCycleSurface, poi: s.showCyclePoi, poiTypes: s.cyclePoiTypes, spots: s.showCycleSpots, trails: s.showCycleTrails }, k * background, background < 1 ? 0.4 : 1);
    // Plain mode: the whole route in one solid colour (incl. unverified parts, no dashes).
    map.setPaintProperty('bce-route-matched', 'line-color', simple ? SIMPLE_ROUTE_COLOR : ['get', 'color']);
    map.setPaintProperty('bce-route-unmatched', 'line-color', simple ? SIMPLE_ROUTE_COLOR : '#f1f5f9');
    map.setPaintProperty('bce-route-unmatched', 'line-dasharray', simple ? [1, 0] : [1.2, 1]);
    map.setPaintProperty('bce-route-unmatched', 'line-width', simple ? ['interpolate', ['linear'], ['zoom'], 11, 4.5, 15, 8] : ['interpolate', ['linear'], ['zoom'], 11, 3, 15, 6]);
    // the route screen is about the chosen one
    for (const id of ['bce-candidates', 'bce-candidates-casing']) map.setLayoutProperty(id, 'visibility', s.tripOpen && s.activeRoute ? 'none' : 'visible');
    map.setPaintProperty('bce-candidates', 'line-color', dark ? '#dfe5e0' : '#5b655f');
    map.setPaintProperty('bce-candidates-casing', 'line-color', dark ? '#0b1220' : '#fbfbf8');
    map.setPaintProperty('bce-candidates-casing', 'line-opacity', 0.85);
    map.setPaintProperty('bce-infra-selected', 'line-opacity', 0.75 * k);
    const visibleCats = CATEGORY_ORDER.filter((c) => s.showInfra && s.visibleCategories[c] && c !== 'not_infrastructure');
    map.setPaintProperty('bce-infra-casing', 'line-color', dark ? '#0b1220' : '#fbfbf8');
    map.setFilter('bce-infra-casing', ['in', ['get', 'category'], ['literal', visibleCats]]);
    map.setPaintProperty('bce-infra-casing', 'line-opacity', infraCasingOpacity((lineHalo(basemapRef.current) ? 0.85 : 0.45) * infraOpacity * k * dim * (background < 1 ? 0 : 1)));
    map.setFilter('bce-infra-selected', ['==', ['get', 'id'], s.selectedFeatureId ?? -1]);
  }, []);

  /** Moves the feature-state "focus" to hover ?? selection and re-dims the other lines. */
  const updateFocus = useCallback(() => {
    const map = mapRef.current;
    if (!map || !map.getSource('bce-infra')) return;
    const next = hoverRef.current ?? useAppStore.getState().selectedFeatureId;
    if (focusRef.current === next) {
      applyLayerState(); // same line, but hover ⇄ selection changes the dim level
      return;
    }
    if (focusRef.current !== null) map.setFeatureState({ source: 'bce-infra', id: focusRef.current }, { focus: false });
    focusRef.current = next;
    if (next !== null) map.setFeatureState({ source: 'bce-infra', id: next }, { focus: true });
    applyLayerState();
  }, [applyLayerState]);

  /** Hillshade visibility and the 3D terrain; re-applied after every basemap switch. */
  const applyTerrainState = useCallback((animate: boolean) => {
    const map = mapRef.current;
    if (!map || !map.getLayer(HILLSHADE_LAYER)) return;
    const s = useAppStore.getState();
    const saving = !!s.ride && s.rideSaver; // the relief is the most expensive part of the map
    map.setLayoutProperty(HILLSHADE_LAYER, 'visibility', (s.hillshade || s.terrain3d) && !saving ? 'visible' : 'none');
    const on = !!map.getTerrain();
    const want = s.terrain3d && !saving;
    if (want && !on) {
      map.setTerrain(terrainSpec());
      if (animate && map.getPitch() < 30) map.easeTo({ pitch: TERRAIN_PITCH, duration: 900 });
    } else if (!want && on) {
      map.setTerrain(null);
      if (animate) map.easeTo({ pitch: 0, bearing: 0, duration: 700 });
    }
  }, []);

  // ---------- style loading with timeout / error / retry ----------
  const loadBasemap = useCallback(async () => {
    const map = mapRef.current;
    if (!map || !basemap) return;
    setStyleStatus({ status: 'loading' });
    setTileWarning(false);
    tileErrorsRef.current = { errors: 0, loaded: 0 };
    try {
      const style = styleForBasemap(await fetchStyle(basemap.url), basemap);
      map.setStyle(style, { diff: false });
      map.getContainer().dataset.basemap = basemap.id;
      setStyleStatus({ status: 'ready' });
    } catch (e) {
      setStyleStatus({ status: 'error', message: (e as Error).message });
    }
  }, [basemap]);

  // init map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BLANK_STYLE,
      transformRequest: (url) => glyphRequest(url),
      center: BRNO_CENTER,
      zoom: 12.3,
      maxZoom: 19,
      minZoom: 5,
      attributionControl: false,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 3),
      cooperativeGestures: false,
      locale: controlTexts(),
    });
    mapRef.current = map;
    // phones start with the sheet half open: keep the city centre in the free part of the map
    if (window.innerWidth < 900 && useAppStore.getState().sheet === 'half') map.panBy([0, window.innerHeight * 0.2], { animate: false });
    setMapHandle(map);
    (window as unknown as { __bceMap?: MlMap }).__bceMap = map;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(
      new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false, showAccuracyCircle: true }),
      'top-right',
    );
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 120 }), 'bottom-left');
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: [
          i18n.t('map.attrCity'),
          i18n.t('map.attrRouting'),
        ],
      }),
      'bottom-right',
    );
    // phones: the credits are shown in full first, then fold into their button (the library does it only on a drag)
    window.setTimeout(() => {
      const el = map.getContainer().querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show');
      el?.classList.remove('maplibregl-compact-show');
      el?.removeAttribute('open');
    }, 5000);

    map.on('style.load', () => {
      const terrain = terrainRef.current;
      if (terrain) addTerrainLayers(map, terrain, !!basemapRef.current?.dark, basemapRef.current?.variant);
      const noiseCfg = noiseCfgRef.current;
      if (noiseCfg?.available) addNoiseLayer(map, noiseCfg.attribution, !!basemapRef.current?.dark);
      const trafficCfg = trafficCfgRef.current;
      if (trafficCfg?.available) addTrafficJamLayer(map, trafficCfg.attribution); // under the cycling overlays
      addOverlays(map, overlayRef.current);
      const halo = lineHalo(basemapRef.current);
      if (halo) map.setPaintProperty('bce-infra-casing', 'line-color', halo);
      if (trafficCfg?.available) addTrafficIncidentLayer(map); // above the cycling lines, below labels
      // a new style has fresh feature-state: focus must be set again
      focusRef.current = null;
      hoverRef.current = null;
      updateFocus();
      applyLayerState();
      applyTerrainState(false);
      setMapReady(true);
      setStyleGen((g) => g + 1);
    });
    map.on('zoomend', () => setZoom(map.getZoom()));
    map.on('rotate', () => {
      const turned = Math.abs(map.getBearing()) > 0.5 || map.getPitch() > 0.5;
      map.getContainer().toggleAttribute('data-turned', turned);
      document.documentElement.style.setProperty('--bce-turned', turned ? '54px' : '0px');
    });
    map.on('moveend', () => {
      const c = map.getCenter();
      const g = (v: number) => Math.round(v / 0.05) * 0.05;
      setWeatherAt((p) => (Math.abs(p[0] - g(c.lng)) < 1e-6 && Math.abs(p[1] - g(c.lat)) < 1e-6 ? p : [g(c.lng), g(c.lat)]));
    });
    map.on('error', (e) => {
      const err = e as unknown as { sourceId?: string; tile?: unknown; error?: { status?: number; message?: string } };
      if (err.sourceId === CYCLE_SOURCE) setCycleFailed(true);
      if (err.sourceId && err.sourceId.startsWith('bce-')) return;
      tileErrorsRef.current.errors++;
      const t = tileErrorsRef.current;
      if (t.errors >= 6 && t.errors > t.loaded) setTileWarning(true);
    });
    map.on('data', (e) => {
      const ev = e as unknown as { dataType?: string; tile?: unknown; sourceId?: string };
      if (ev.dataType === 'source' && ev.tile && ev.sourceId === CYCLE_SOURCE) setCycleFailed(false);
      if (ev.dataType === 'source' && ev.tile && !ev.sourceId?.startsWith('bce-')) tileErrorsRef.current.loaded++;
    });

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      setMapHandle(null);
    };
  }, [applyLayerState, applyTerrainState, updateFocus]);

  useEffect(() => {
    if (basemap) loadBasemap();
  }, [basemap, loadBasemap]);

  // ---------- sync overlay data ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getSource('bce-infra')) return;
    setSourceData(map, 'bce-infra', overlay.infra);
  }, [overlay.infra, mapReady]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getSource('bce-route')) return;
    setSourceData(map, 'bce-route', overlay.route);
    setSourceData(map, 'bce-candidates', overlay.candidates);
    setSourceData(map, 'bce-manual', overlay.manual);
    setSourceData(map, 'bce-selected-section', overlay.selectedSection);
    setSourceData(map, 'bce-route-start', overlay.routeStart);
    setSourceData(map, 'bce-route-end', overlay.routeEnd);
    setSourceData(map, 'bce-route-class', overlay.routeClasses);
  }, [overlay.route, overlay.candidates, overlay.manual, overlay.selectedSection, overlay.routeStart, overlay.routeEnd, overlay.routeClasses, mapReady]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getSource('bce-stairs')) return;
    setSourceData(map, 'bce-stairs', overlay.stairs);
    setSourceData(map, 'bce-stairs-selected', overlay.selectedStair);
  }, [overlay.stairs, overlay.selectedStair, mapReady]);

  // ---------- live traffic data ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getSource(TRAFFIC_JAMS_SOURCE)) return;
    const d = traffic.data;
    setSourceData(map, TRAFFIC_JAMS_SOURCE, {
      type: 'FeatureCollection',
      features: (d?.jams ?? []).map((j) => ({
        type: 'Feature',
        properties: { level: j.level, speed: j.speed, delay: j.delay, street: j.street, length: j.length },
        geometry: { type: 'LineString', coordinates: j.coordinates },
      })),
    });
    setSourceData(map, TRAFFIC_INCIDENTS_SOURCE, {
      type: 'FeatureCollection',
      features: (d?.incidents ?? []).map((i) => ({ type: 'Feature', properties: { kind: i.kind, subtype: i.subtype, street: i.street }, geometry: { type: 'Point', coordinates: i.position } })),
    });
  }, [traffic.data, mapReady, styleGen]);

  // ---------- stairs fallback: collect highway=steps from the basemap tiles while OSM data is missing ----------
  const tilePiecesRef = useRef(new Map<string, TileStepFeature>());
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || tab !== 'stairs' || stairsView.mode !== 'tiles') return;
    const collect = () => {
      if (!map.getSource('openmaptiles')) return;
      const pieces = tilePiecesRef.current;
      const before = pieces.size;
      for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation', filter: ['==', ['get', 'subclass'], 'steps'] })) {
        const g = f.geometry;
        const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
        for (const c of lines) {
          if (c.length < 2 || pieces.size >= 20000) continue;
          const coords = c.map((p) => [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))] as LngLat);
          pieces.set(coords.map((p) => p.join(',')).join(';'), { coordinates: coords, properties: f.properties ?? {} });
        }
      }
      if (pieces.size !== before || useAppStore.getState().tileStairs.length === 0) {
        useAppStore.getState().set({ tileStairs: stairsFromTiles([...pieces.values()]) });
      }
    };
    collect();
    map.on('idle', collect);
    return () => {
      map.off('idle', collect);
    };
  }, [tab, stairsView.mode, mapReady]);

  useEffect(applyLayerState, [visible, showInfra, opacity, overlayOpacity, routeColorMode, showNoise, showTraffic, showCycleRoutes, showCycleSurface, showCyclePoi, cyclePoiTypes, showCycleSpots, showCycleTrails, config?.cycle.ready, selectedFeatureId, mapReady, overlay.routeClasses, tripOpen, riding, tab, activeRoute, applyLayerState]);

  const hasRoute = !!analysis?.sections.length;
  useEffect(updateFocus, [selectedFeatureId, mapReady, infra, updateFocus]);
  useEffect(() => {
    if (mapReady) applyTerrainState(!useAppStore.getState().ride); // the ride moves the map itself
  }, [hillshade, terrain3d, saving, mapReady, applyTerrainState]);

  // ---------- waypoint markers (draggable) ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = (planShown ? waypoints : []).map((w, i) => {
      const el = document.createElement('div');
      const isStart = i === 0;
      const isEnd = i === waypoints.length - 1 && hasEnd({ waypoints, roundTrip });
      el.className = `bce-waypoint${isEnd ? ' bce-waypoint-end' : ''}`;
      if (!isEnd) el.style.background = isStart ? '#17201c' : '#56605a';
      el.textContent = isStart ? i18n.t('wp.start') : isEnd ? i18n.t('wp.end') : String(i);
      el.title = i18n.t('map.waypointTitle', { name: w.name });
      el.setAttribute('aria-label', i18n.t('map.waypointAria', { name: w.name }));
      const marker = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(w.position).addTo(map);
      marker.on('dragend', () => {
        const p = marker.getLngLat();
        useAppStore.getState().moveWaypoint(w.id, [Number(p.lng.toFixed(6)), Number(p.lat.toFixed(6))]);
        void nameWaypoint(w.id);
      });
      return marker;
    });
  }, [waypoints, roundTrip, lang, planShown]);

  // ---------- my places (home screen only: elsewhere they would catch clicks meant for the map) ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || tab !== 'map' || tripOpen) return;
    const target = routeDestination(places, waypoints);
    const pins = places.flatMap((p) => {
      if (!p.position) return [];
      const position = p.position;
      const name = p.name ?? i18n.t(`home.kind.${p.kind}`);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `bce-place${p.id === target?.id ? ' bce-place-on' : ''}`;
      el.dataset.testid = `pin-${p.id}`;
      el.title = name;
      el.setAttribute('aria-label', i18n.t('home.pin', { name }));
      el.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PLACE_PATHS[p.kind] ?? PLACE_PATHS.other}"/></svg>`;
      el.addEventListener('click', (e) => {
        e.stopPropagation(); // not a click on the map under the pin
        goTo({ name, position });
      });
      return [new maplibregl.Marker({ element: el }).setLngLat(position).addTo(map)];
    });
    return () => pins.forEach((m) => m.remove());
  }, [places, waypoints, tab, tripOpen, lang, mapReady, goTo]);

  // One temporary pin for the catalogue selection, independent of OSM layer visibility.
  const urban = useAppStore((s) => s.cycleDetail?.poi?.urban);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !urban) return;
    const pin = new maplibregl.Marker({ color: urban.approximate ? '#a46518' : '#007c73' })
      .setLngLat(urban.position).addTo(map);
    return () => { pin.remove(); };
  }, [mapReady, urban]);

  // ---------- fit bounds ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitRequest) return;
    const [a, b, c, d] = fitRequest.bounds;
    map.resize(); // a panel under the map may have just changed its height
    const mobile = window.innerWidth < 900;
    // room for the times of the variants, which stand at the outer edges of a loop
    const { candidates, loops, tab, sheet, tripOpen: trip } = useAppStore.getState();
    const variants = (candidates.length > 1 || loops === 'coming') && tab === 'planner' && !trip;
    // a single point (e.g. "my location" alone): street level, but keep the neighbourhood in view
    const single = a === c && b === d;
    map.fitBounds(
      [
        [a, b],
        [c, d],
      ],
      { padding: mobile ? { top: ['slope', 'noise'].includes(useAppStore.getState().routeColorMode) ? 130 : 70, bottom: tab === 'rides' && sheet === 'peek' ? 110 : window.innerHeight * 0.55, left: variants ? 62 : 30, right: 84 } : { top: 60, left: 60, right: 100, bottom: legendClearance() }, maxZoom: single ? SINGLE_POINT_ZOOM : 16, duration: 700 },
    );
  }, [fitRequest]);

  // The route screen takes a part of the map for the profile: show the whole route again.
  useEffect(() => {
    const s = useAppStore.getState();
    const b = tripOpen && !s.ride && s.activeRoute ? linesBounds(s.activeRoute.lines) : null;
    if (b) s.fitTo(b);
  }, [tripOpen]);

  // ---------- interactions ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const queryLayers = (layers: string[]) => layers.filter((l) => map.getLayer(l));

    const onClick = (e: maplibregl.MapMouseEvent) => {
      const s = useAppStore.getState();
      if (s.ride && s.tripOpen) return; // a touch while riding must not open anything
      if (s.tripOpen && s.activeRoute) {
        // the route screen: a stop shows its detail, a click on the route chooses the place
        const poi = cyclePoiAt(map, e.point);
        const box: [maplibregl.PointLike, maplibregl.PointLike] = [[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]];
        if (poi) s.set({ cycleDetail: { poi, routes: [], way: null, trail: null } });
        else if (map.queryRenderedFeatures(box, { layers: queryLayers([...ROUTE_LAYER_IDS, ROUTE_CLASS_LAYER]) }).length)
          s.set({ cycleDetail: null, tripAt: nearestOnRoute(samplePoints(s.activeRoute.lines, 25), [e.lngLat.lng, e.lngLat.lat]) });
        return;
      }
      if (s.tab === 'rides' && s.rideOpen === null) {
        const hit = map.queryRenderedFeatures([[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]], { layers: queryLayers([MY_RIDES_LAYER]) });
        if (hit.length) return s.set({ rideOpen: String(hit[0].properties.id), sheet: 'half' });
      }
      if (s.tab === 'stairs') {
        const hit = map.queryRenderedFeatures([[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]], { layers: queryLayers(STAIRS_LAYER_IDS) });
        if (hit.length) s.set({ selectedStairId: String(hit[0].properties.id) });
        return;
      }
      if (isAddingPoints(s)) {
        const p: [number, number] = [Number(e.lngLat.lng.toFixed(6)), Number(e.lngLat.lat.toFixed(6))];
        if (s.plannerMode === 'auto') {
          s.addWaypoint(p);
          const added = useAppStore.getState().waypoints.at(-1);
          if (added) void nameWaypoint(added.id);
        }
        else s.set({ manualLine: [...s.manualLine, p] });
        return;
      }
      const box: [maplibregl.PointLike, maplibregl.PointLike] = [
        [e.point.x - 6, e.point.y - 6],
        [e.point.x + 6, e.point.y + 6],
      ];
      const poi = cyclePoiAt(map, e.point);
      if (poi) {
        s.set({ cycleDetail: { poi, routes: [], way: null, trail: null }, selectedFeatureId: null });
        return;
      }
      const cars = routeColorModeOf(s) === 'cars'; // drawn by its own layer, with the same sections
      const route = map.queryRenderedFeatures(box, { layers: queryLayers(cars ? [ROUTE_CLASS_LAYER, ...ROUTE_LAYER_IDS] : ROUTE_LAYER_IDS) });
      if (route.length) {
        // sections are listed with the route, so leave any other panel
        const own = s.activeRoute?.kind === 'gpx' ? 'gpx' : 'planner';
        s.set({ cycleDetail: null, selectedSectionId: Number(route[0].properties.sectionId), analysisOpen: true, planDetails: true, tab: own, ...(s.sheet === 'peek' ? { sheet: 'half' as const } : {}) });
        return;
      }
      const other = map.queryRenderedFeatures(box, { layers: queryLayers(['bce-candidates']) })[0];
      const variant = other && s.candidates.find((c) => c.id === other.properties.id);
      if (variant) {
        selectCandidate(variant);
        s.set({ cycleDetail: null });
        return;
      }
      const feats = map.queryRenderedFeatures(box, { layers: queryLayers(INFRA_LAYER_IDS) });
      const lines = cycleLinesAt(map, e.point);
      s.set({ cycleDetail: lines && { ...lines, poi: null }, selectedFeatureId: feats.length ? Number(feats[0].properties.id) : null });
    };

    const setHover = (id: number | null) => {
      if (hoverRef.current === id) return;
      if (hoverRef.current !== null && map.getSource('bce-infra')) map.setFeatureState({ source: 'bce-infra', id: hoverRef.current }, { hover: false });
      hoverRef.current = id;
      if (id !== null && map.getSource('bce-infra')) map.setFeatureState({ source: 'bce-infra', id }, { hover: true });
      updateFocus();
    };

    const onMove = (e: maplibregl.MapMouseEvent) => {
      const s = useAppStore.getState();
      if (s.ride && s.tripOpen) return setHoverInfo(null);
      if (s.tab === 'stairs') {
        const hit = map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: queryLayers(STAIRS_LAYER_IDS) });
        map.getCanvas().style.cursor = hit.length ? 'pointer' : '';
        setHover(null);
        setHoverInfo(hit.length ? { x: e.point.x, y: e.point.y, label: i18n.t('stairs.hover', { info: hit[0].properties.label }) } : null);
        return;
      }
      if (isAddingPoints(s)) {
        map.getCanvas().style.cursor = 'crosshair';
        setHover(null);
        setHoverInfo(null);
        return;
      }
      const box: [maplibregl.PointLike, maplibregl.PointLike] = [
        [e.point.x - 5, e.point.y - 5],
        [e.point.x + 5, e.point.y + 5],
      ];
      const ridden = s.tab === 'rides' && s.rideOpen === null ? map.queryRenderedFeatures(box, { layers: queryLayers([MY_RIDES_LAYER]) }) : [];
      if (ridden.length) {
        map.getCanvas().style.cursor = 'pointer';
        setHover(null);
        setHoverInfo({ x: e.point.x, y: e.point.y, label: String(ridden[0].properties.label) });
        return;
      }
      const trafficHit = s.showTraffic ? map.queryRenderedFeatures(box, { layers: queryLayers([TRAFFIC_INCIDENTS_LAYER, TRAFFIC_JAMS_LAYER]) }) : [];
      if (trafficHit.length) {
        map.getCanvas().style.cursor = '';
        setHover(null);
        setHoverInfo({ x: e.point.x, y: e.point.y, label: trafficLabel(trafficHit[0].properties as Record<string, unknown>) });
        return;
      }
      const poi = cyclePoiAt(map, e.point);
      if (poi) {
        const type = i18n.t(`cycle.poi.${poi.type}`);
        map.getCanvas().style.cursor = 'pointer';
        setHover(null);
        setHoverInfo({ x: e.point.x, y: e.point.y, label: poi.name ? `${poi.name} · ${type}` : type });
        return;
      }
      const slopeHit = map.getLayoutProperty(ROUTE_CLASS_LAYER, 'visibility') === 'visible' ? map.queryRenderedFeatures(box, { layers: queryLayers([ROUTE_CLASS_LAYER]) }) : [];
      const route = slopeHit.length ? [] : map.queryRenderedFeatures(box, { layers: queryLayers(ROUTE_LAYER_IDS) });
      const feats: MapGeoJSONFeature[] = route.length || slopeHit.length ? [] : map.queryRenderedFeatures(box, { layers: queryLayers(INFRA_LAYER_IDS) });
      if (slopeHit.length) {
        const p = slopeHit[0].properties as { classId: string; grade?: number; length: number };
        const cars = routeColorModeOf(s) === 'cars';
        map.getCanvas().style.cursor = cars ? 'pointer' : '';
        setHover(null);
        const label = cars
          ? i18n.t('cars.hover', { cls: i18n.t(`cars.class.${p.classId}`), length: Math.round(p.length) })
          : s.routeColorMode === 'noise'
            ? i18n.t('noise.hover', { cls: i18n.t(`noise.class.${p.classId}`), range: i18n.t(`noise.range.${p.classId}`), length: Math.round(p.length) })
            : i18n.t('slope.hover', { cls: i18n.t(`slope.class.${p.classId}`), grade: formatGrade(p.grade ?? 0), length: Math.round(p.length) });
        setHoverInfo({ x: e.point.x, y: e.point.y, label });
      } else if (route.length) {
        map.getCanvas().style.cursor = 'pointer';
        setHover(null);
        setHoverInfo({ x: e.point.x, y: e.point.y, label: i18n.t('map.hoverRoute', { label: route[0].properties.label }) });
      } else if (map.queryRenderedFeatures(box, { layers: queryLayers(['bce-candidates']) }).length) {
        map.getCanvas().style.cursor = 'pointer';
        setHover(null);
        setHoverInfo({ x: e.point.x, y: e.point.y, label: i18n.t('planner.pickVariant') });
      } else if (feats.length) {
        const f = feats[0];
        map.getCanvas().style.cursor = 'pointer';
        setHover(Number(f.properties.id));
        const cat = f.properties.category as InfraCategory;
        setHoverInfo({ x: e.point.x, y: e.point.y, label: `${CATEGORIES[cat] ? categoryLabel(cat, currentLang()) : cat} · ${f.properties.originalType ?? i18n.t('map.noType')}` });
      } else {
        // routes and surface: the click opens the detail, a tooltip over every street would be too much
        map.getCanvas().style.cursor = cycleLinesAt(map, e.point) ? 'pointer' : '';
        setHover(null);
        setHoverInfo(null);
      }
    };
    const onLeave = () => {
      setHover(null);
      setHoverInfo(null);
    };
    map.on('click', onClick);
    map.on('mousemove', onMove);
    map.on('mouseout', onLeave);
    return () => {
      map.off('click', onClick);
      map.off('mousemove', onMove);
      map.off('mouseout', onLeave);
    };
  }, [updateFocus, selectCandidate]);

  useEffect(() => {
    const map = mapRef.current;
    if (map) map.getCanvas().style.cursor = adding ? 'crosshair' : '';
  }, [adding]);

  // the controls read their texts only once, when the map is created
  useEffect(() => {
    if (!mapReady) return;
    for (const [name, key] of Object.entries(CONTROL_BUTTONS)) {
      const el = containerRef.current?.querySelector<HTMLElement>(`.maplibregl-ctrl-${name}`);
      el?.setAttribute('aria-label', i18n.t(`map.${key}`));
      if (el) el.title = i18n.t(`map.${key}`);
    }
  }, [lang, mapReady]);

  const showError = styleStatus.status === 'error' || !!configError;
  return (
    <Box data-riding={riding || undefined} sx={{ isolation: 'isolate', position: 'relative', width: '100%', height: '100%', bgcolor: 'background.default' }}>
      <Box ref={containerRef} data-testid="map-container" sx={{ position: 'absolute', inset: 0 }} role="region" aria-label={t('map.region')} />

      {styleStatus.status === 'loading' && (
        <Paper elevation={3} sx={{ position: 'absolute', top: fromTop(12), left: '50%', transform: 'translateX(-50%)', px: 2, py: 1, display: 'flex', gap: 1, alignItems: 'center' }}>
          <CircularProgress size={16} />
          <Typography variant="body2">{t('map.loadingStyle')}</Typography>
        </Paper>
      )}

      {showError && urban && (
        <Alert severity="warning" sx={{ position: 'absolute', bottom: 12, left: 12, zIndex: 2 }}>
          {t('map.styleFailed')}
        </Alert>
      )}
      {showError && !urban && (
        <Box
          role="alert"
          data-testid="basemap-error"
          sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', bgcolor: 'rgba(15,23,36,0.55)', zIndex: 5, p: 2 }}
        >
          <Paper sx={{ p: 3, maxWidth: 440 }}>
            <Typography variant="h6" gutterBottom>
              {t('map.styleFailed')}
            </Typography>
            <Typography variant="body2" color="text.secondary" paragraph>
              {configError ? t('map.configFailed') : styleStatus.message}
            </Typography>
            <Typography variant="body2" color="text.secondary" paragraph>
              {t('map.providerHelp', { name: basemap ? t(`basemap.${basemap.id}`, { defaultValue: basemap.label }) : '–' })}
            </Typography>
            <Button variant="contained" startIcon={<RefreshIcon />} onClick={() => (configError ? refetchConfig() : loadBasemap())}>
              {t('map.retry')}
            </Button>
          </Paper>
        </Box>
      )}

      {tileWarning && !showError && (
        <Alert
          severity="warning"
          sx={{ position: 'absolute', top: fromTop(12), left: '50%', transform: 'translateX(-50%)', zIndex: 4, maxWidth: 'calc(100% - 120px)' }}
          action={
            <Button color="inherit" size="small" onClick={loadBasemap}>
              {t('map.again')}
            </Button>
          }
        >
          {t('map.tilesFailing')}
        </Alert>
      )}

      {hoverInfo && (
        <Box
          sx={{
            position: 'absolute',
            left: hoverInfo.x + 14,
            top: hoverInfo.y + 14,
            pointerEvents: 'none',
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            px: 1,
            py: 0.5,
            borderRadius: 1,
            fontSize: 13,
            maxWidth: 280,
            zIndex: 3,
          }}
        >
          {hoverInfo.label}
        </Box>
      )}

      {mapReady && mapRef.current && <VariantsOnMap map={mapRef.current} />}
      {mapReady && mapRef.current && <TrackOnMap map={mapRef.current} styleGen={styleGen} />}
      {mapReady && mapRef.current && <TripOnMap map={mapRef.current} styleGen={styleGen} />}
      {mapReady && mapRef.current && <RideOnMap map={mapRef.current} />}
      {adding && ((plannerMode === 'auto' && waypoints.length === 0) || (plannerMode === 'manual' && manualLine.length === 0)) && (
        <Paper sx={{ position: 'absolute', top: fromTop(config?.weather.available ? 64 : 12), left: 12, px: 1.5, py: 0.75, zIndex: 2, maxWidth: 'calc(100% - 80px)' }} elevation={3} data-testid="planner-hint">
          <Typography variant="caption">
            {plannerMode === 'auto' ? t('map.hintAuto') : t('map.hintManual')}
          </Typography>
        </Paper>
      )}

      <FeatureInspector />
      <CycleInspector />
      {!riding && (
        <>
          <MenuButton />
          {config?.weather.available && <WeatherChip center={weatherAt} />}
          <LegendStack>
            <Box style={{ pointerEvents: 'none' }} sx={{ display: 'flex', flexWrap: { md: 'wrap' }, alignItems: { xs: 'flex-start', md: 'flex-end' }, gap: 1, maxWidth: '100%', '& > *': { pointerEvents: 'auto' } }}>
              <LegendCard />
              {config?.cycle.available && config.cycle.ready && !cycleFailed && <CycleHint zoom={zoom} onZoom={(z) => mapRef.current?.easeTo({ zoom: z + 0.2 })} />}
            </Box>
            {routeColorMode === 'slope' && hasRoute && <SlopeLegend query={slope} />}
            {routeColorMode === 'noise' && hasRoute && <RouteNoiseLegend query={noise} />}
            {showNoise && config?.noise.available && <NoiseMapLegend zoomedOut={zoom < NOISE_MIN_ZOOM} />}
            {showTraffic && config?.traffic.available && <TrafficLegend query={traffic} />}
            {config?.cycle.available && (
              <CycleNotice
                cfg={config.cycle}
                failed={cycleFailed}
                onRetry={() => mapRef.current && retryCycleTiles(mapRef.current)}
              />
            )}
          </LegendStack>
          <RouteColorButton />
        </>
      )}
    </Box>
  );
}
