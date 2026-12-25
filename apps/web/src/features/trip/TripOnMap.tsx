import { useEffect, useRef } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MlMap } from 'maplibre-gl';
import { useTrip, tripPlaceAt } from '../../hooks/useTrip';
import { useAppStore } from '../../store/useAppStore';

/** Part of the map not covered by the phone sheet. */
const freeHeight = (map: MlMap) => {
  const h = map.getContainer().clientHeight;
  return window.innerWidth < 900 ? h * 0.5 : h;
};

/** The route screen on the map: stops, the hardest climb and the place chosen in the profile. */
export function TripOnMap({ map, styleGen }: { map: MlMap; styleGen: number }) {
  const trip = useTrip();
  const at = useAppStore((s) => (s.ride ? null : s.tripAt));
  const cursor = useRef<maplibregl.Marker | null>(null);

  useEffect(() => {
    const src = map.getSource('bce-route-climb') as GeoJSONSource | undefined;
    const climb = trip?.climb;
    const coordinates = climb ? trip.points.filter((p) => p.d >= climb.from && p.d <= climb.to).map((p) => p.p) : [];
    src?.setData({ type: 'FeatureCollection', features: coordinates.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } }] : [] });
  }, [map, trip, styleGen]);

  useEffect(() => {
    const marks = (trip?.stops ?? []).map((s) => {
      // mouse shortcut only: the same stops are buttons in the list
      const el = document.createElement('div');
      el.className = 'bce-stop';
      el.setAttribute('aria-hidden', 'true');
      el.title = s.main.name ?? '';
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        useAppStore.getState().set({ tripAt: s.d });
      });
      return new maplibregl.Marker({ element: el }).setLngLat(s.main.position).addTo(map);
    });
    return () => marks.forEach((m) => m.remove());
  }, [map, trip?.stops]);

  const place = trip && at !== null ? tripPlaceAt(trip, at).point.p : null;
  const [lng, lat] = place ?? [null, null];
  useEffect(() => {
    if (lng === null || lat === null) {
      cursor.current?.remove();
      cursor.current = null;
      return;
    }
    if (!cursor.current) {
      const el = document.createElement('div');
      el.className = 'bce-trip-at';
      el.dataset.testid = 'trip-marker';
      cursor.current = new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
    } else cursor.current.setLngLat([lng, lat]);
    const { x, y } = map.project([lng, lat]);
    const [w, h] = [map.getContainer().clientWidth, freeHeight(map)];
    if (x < 40 || y < 40 || x > w - 60 || y > h - 40) map.easeTo({ center: [lng, lat], offset: [0, h / 2 - map.getContainer().clientHeight / 2], duration: 250 });
  }, [map, lng, lat]);
  useEffect(() => () => void cursor.current?.remove(), []);
  return null;
}
