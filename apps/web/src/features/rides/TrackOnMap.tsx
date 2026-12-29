import { useEffect, useMemo } from 'react';
import type { ExpressionSpecification, GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import { trackLines } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { useAllRideLines, useOpenRide } from '../../hooks/useRides';
import { fmtDate, fmtKm } from '../../services/format';
import { linesBounds } from '../../services/geometry';
import { useAppStore } from '../../store/useAppStore';
import { overlayAnchor } from '../map/basemapStyle';
import { EMPTY_FC } from '../map/mapLayers';
import { SIMPLE_ROUTE_COLOR } from '../map/RouteColorButton';

const SOURCE = 'bce-track';
/** All rides together. */
export const MY_RIDES_LAYER = 'bce-my-rides';
/** Lighter than the route: these lines have no casing and must stand out on dark photos. */
const MY_RIDES_COLOR = '#ff4054';

const width = (far: number, near: number): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], 11, far, 15, near];
const feature = (coordinates: LngLat[], properties: object = {}): GeoJSON.Feature => ({ type: 'Feature', properties: { ...properties }, geometry: { type: 'LineString', coordinates } });

function addLayers(map: MlMap) {
  const before = overlayAnchor(map.getStyle().layers);
  const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
  map.addSource(MY_RIDES_LAYER, { type: 'geojson', data: EMPTY_FC });
  // see-through: where one rides often, the lines add up to a strong one
  map.addLayer({ id: MY_RIDES_LAYER, type: 'line', source: MY_RIDES_LAYER, layout: { 'line-join': 'round' }, paint: { 'line-color': MY_RIDES_COLOR, 'line-opacity': 0.75, 'line-width': width(4, 7) } }, before);
  map.addSource(SOURCE, { type: 'geojson', data: EMPTY_FC });
  map.addLayer({ id: 'bce-track-casing', type: 'line', source: SOURCE, layout, paint: { 'line-color': '#fbfbf8', 'line-width': width(6, 10) } }, before);
  map.addLayer({ id: 'bce-track', type: 'line', source: SOURCE, layout, paint: { 'line-color': SIMPLE_ROUTE_COLOR, 'line-width': width(3.5, 6) } }, before);
}

/** The diary on the map: the ways of all rides, or of the opened one. */
export function TrackOnMap({ map, styleGen }: { map: MlMap; styleGen: number }) {
  const { data: ride } = useOpenRide();
  const all = useAllRideLines();
  const track = ride?.track;
  const one = useMemo(() => (track ? trackLines(track) : null), [track]);
  useEffect(() => {
    if (!map.getSource(SOURCE)) {
      if (!one && !all) return;
      addLayers(map);
    }
    const fill = (id: string, features: GeoJSON.Feature[]) => (map.getSource(id) as GeoJSONSource).setData({ type: 'FeatureCollection', features });
    fill(SOURCE, (one ?? []).map((l) => feature(l)));
    fill(MY_RIDES_LAYER, (all ?? []).flatMap((r) => r.lines.map((l) => feature(l, { id: r.id, label: `${r.name} · ${fmtDate(r.startedAt)} · ${fmtKm(r.distance)}` }))));
  }, [map, one, all, styleGen]);
  // a new name of a ride is no reason to move the map
  const shown = one ? 'one' : all?.map((r) => r.id).join();
  useEffect(() => {
    const b = linesBounds(one ?? all?.flatMap((r) => r.lines) ?? []);
    if (b) useAppStore.getState().fitTo(b);
  }, [one, shown]);
  return null;
}
