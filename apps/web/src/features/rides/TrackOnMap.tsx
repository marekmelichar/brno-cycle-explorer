import { useEffect } from 'react';
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import { trackLines } from '@bce/geo';
import { useOpenRide } from '../../hooks/useRides';
import { linesBounds } from '../../services/geometry';
import { useAppStore } from '../../store/useAppStore';
import { overlayAnchor } from '../map/basemapStyle';
import { EMPTY_FC } from '../map/mapLayers';
import { SIMPLE_ROUTE_COLOR } from '../map/RouteColorButton';

const SOURCE = 'bce-track';

/** The way of the ride opened in the diary. */
export function TrackOnMap({ map, styleGen }: { map: MlMap; styleGen: number }) {
  const { data: ride } = useOpenRide();
  const track = ride?.track;
  useEffect(() => {
    if (!map.getSource(SOURCE)) {
      if (!track) return;
      map.addSource(SOURCE, { type: 'geojson', data: EMPTY_FC });
      const before = overlayAnchor(map.getStyle().layers);
      const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
      map.addLayer({ id: 'bce-track-casing', type: 'line', source: SOURCE, layout, paint: { 'line-color': '#fbfbf8', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 6, 15, 10] } }, before);
      map.addLayer({ id: 'bce-track', type: 'line', source: SOURCE, layout, paint: { 'line-color': SIMPLE_ROUTE_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3.5, 15, 6] } }, before);
    }
    (map.getSource(SOURCE) as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: trackLines(track ?? []).map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })),
    });
  }, [map, track, styleGen]);
  useEffect(() => {
    const b = track && linesBounds(trackLines(track));
    if (b) useAppStore.getState().fitTo(b);
  }, [track]);
  return null;
}
