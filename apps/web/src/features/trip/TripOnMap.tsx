import { useEffect, useRef } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MlMap } from 'maplibre-gl';
import { useTrip, tripPlaceAt } from '../../hooks/useTrip';
import { useAppStore } from '../../store/useAppStore';

/** Part of the map not covered by the phone sheet. */
const freeHeight = (map: MlMap) => {
  const h = map.getContainer().clientHeight;
  return window.innerWidth < 900 ? h * 0.5 : h;
};

/** The route screen on the map: stops, steep climbs with the hardest one named, and the place chosen in the profile. */
export function TripOnMap({ map, styleGen }: { map: MlMap; styleGen: number }) {
  const trip = useTrip();
  const at = useAppStore((s) => (s.ride ? null : s.tripAt));
  const riding = useAppStore((s) => !!s.ride);
  const cursor = useRef<maplibregl.Marker | null>(null);

  useEffect(() => {
    const src = map.getSource('bce-route-climb') as GeoJSONSource | undefined;
    const lines = (trip?.steep ?? []).map((r) => trip!.points.filter((p) => p.d >= r.from && p.d <= r.to).map((p) => p.p)).filter((l) => l.length > 1);
    src?.setData({ type: 'FeatureCollection', features: lines.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })) });
  }, [map, trip, styleGen]);

  const climb = riding ? null : trip?.climb;
  useEffect(() => {
    if (!climb || !trip) return;
    // the same place is a button in the list, like the stops
    const el = document.createElement('div');
    el.className = 'bce-climb';
    el.dataset.testid = 'climb-plate';
    el.setAttribute('aria-hidden', 'true');
    el.textContent = `${Math.round(climb.grade)} %`;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      useAppStore.getState().set({ tripAt: climb.from });
    });
    const plate = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -10] }).setLngLat(tripPlaceAt(trip, (climb.from + climb.to) / 2).point.p).addTo(map);
    return () => void plate.remove();
  }, [map, trip, climb]);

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
