import { useEffect, useRef, useState } from 'react';
import { ButtonBase } from '@mui/material';
import SaverIcon from '@mui/icons-material/BatterySaverOutlined';
import CloseIcon from '@mui/icons-material/Close';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import { endRide, useRiding } from '../../hooks/useRide';
import { useNotify } from '../../components/Notifier';
import { canSpeak, speak, stopSpeech } from '../../services/rideVoice';
import { useI18n } from '../../i18n';
import { cameraMoves } from '../../services/ride';
import { useAppStore } from '../../store/useAppStore';
import { FONT, fromTop } from '../../theme';

const ZOOM = 16.5;
const PITCH = 40;
/** Sharpness of the map with the battery saver on: enough for a glance, far fewer points to draw. */
const SAVER_PIXEL_RATIO = 1.5;

const button = {
  position: 'absolute', top: fromTop(12), zIndex: 3, height: 56, gap: 1, fontFamily: FONT, fontWeight: 600, fontSize: 18, borderRadius: '2px',
  boxShadow: '0 0 0 1.5px var(--bce-ink)', '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: 2 },
} as const;

/** The rider on the map: the map turns so that the way ahead is up, until the user moves it. */
function Rider({ map }: { map: MlMap }) {
  const { t, lang } = useI18n();
  const notify = useNotify();
  const voice = useAppStore((s) => s.rideVoice);
  const ride = useAppStore((s) => s.ride)!;
  const marker = useRef<maplibregl.Marker | null>(null);
  /** Kept through every move: a new position interrupts the previous move before it reaches it. */
  const zoomTo = useRef(ZOOM);
  const pinching = useRef(false);
  const setFollow = (follow: boolean) => {
    const s = useAppStore.getState();
    if (s.ride) s.set({ ride: { ...s.ride, follow } });
  };

  useEffect(() => {
    const before = map.getPitch();
    const stop = (e: { originalEvent?: unknown }) => e.originalEvent && setFollow(false);
    const zoom = (e: { type: string; originalEvent?: unknown }) => {
      if (!e.originalEvent) return;
      pinching.current = e.type === 'zoomstart';
      zoomTo.current = map.getZoom();
    };
    map.on('dragstart', stop);
    map.on('rotatestart', stop);
    map.on('zoomstart', zoom);
    map.on('zoomend', zoom);
    return () => {
      map.off('dragstart', stop);
      map.off('rotatestart', stop);
      map.off('zoomstart', zoom);
      map.off('zoomend', zoom);
      marker.current?.remove();
      marker.current = null;
      map.jumpTo({ bearing: 0, pitch: before });
    };
  }, [map]);

  const { fix, bearing, follow } = ride;
  const dark = useAppStore((s) => s.rideDark);
  const saver = useAppStore((s) => s.rideSaver);
  useEffect(() => {
    const full = map.getPixelRatio();
    if (!saver || full <= SAVER_PIXEL_RATIO) return;
    map.setPixelRatio(SAVER_PIXEL_RATIO);
    return () => map.setPixelRatio(full);
  }, [map, saver]);
  /** Height of the panel over the map (phones): the rider stays above it when it opens. */
  const [panel, setPanel] = useState(0);
  useEffect(() => {
    const sheet = document.querySelector('[data-testid="ride-sheet"]');
    if (!sheet) return;
    const ro = new ResizeObserver(() => setPanel(Math.round(sheet.getBoundingClientRect().height)));
    ro.observe(sheet);
    return () => ro.disconnect();
  }, []);
  /** Where the map was sent last, and with what around it. */
  const sent = useRef<{ p: [number, number]; bearing: number; view: string } | null>(null);
  useEffect(() => {
    if (!fix) return;
    if (!marker.current) {
      const el = document.createElement('div');
      el.className = 'bce-rider';
      el.dataset.testid = 'ride-marker';
      el.innerHTML = '<svg viewBox="0 0 56 56" width="56" height="56" aria-hidden="true"><circle cx="28" cy="28" r="25"/><path d="M28 11 41 41 28 34 15 41Z"/></svg>';
      marker.current = new maplibregl.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'viewport' }).setLngLat(fix.p).addTo(map);
    }
    marker.current.setLngLat(fix.p).setRotation(bearing);
    if (!follow) sent.current = null;
    if (!follow || dark || pinching.current) return;
    // low in the free part of the map: more of the way ahead is visible
    const h = map.getContainer().clientHeight;
    const view = `${panel}|${h}|${zoomTo.current}`;
    if (sent.current?.view === view && !cameraMoves(sent.current, { p: fix.p, bearing })) return;
    sent.current = { p: fix.p, bearing, view };
    // a smooth move draws the map all the time, the saver draws it once for a position
    map.easeTo({ animate: !saver, center: fix.p, bearing, pitch: PITCH, zoom: zoomTo.current, offset: [0, (h - panel) * 0.68 - h / 2], duration: 900, easing: (x) => x });
  }, [map, fix, bearing, follow, dark, saver, panel]);

  return (
    <>
      <ButtonBase onClick={endRide} aria-label={t('ride.end')} title={t('ride.end')} data-testid="ride-end" sx={{ ...button, left: 12, width: 56, bgcolor: 'background.paper', color: 'text.primary' }}>
        <CloseIcon />
      </ButtonBase>
      <ButtonBase
        onClick={() => {
          const on = !voice;
          useAppStore.getState().set({ rideVoice: on });
          if (!on) stopSpeech();
          else if (canSpeak(lang)) speak(t('ride.voiceOn'), lang);
          else notify(t('ride.noVoice'), 'info');
        }}
        aria-pressed={voice}
        aria-label={t('ride.voice')}
        data-testid="ride-voice"
        sx={{ ...button, right: 12, width: 56, bgcolor: 'background.paper', color: 'text.primary' }}
      >
        {voice ? <VolumeUpIcon /> : <VolumeOffIcon />}
      </ButtonBase>
      <ButtonBase
        onClick={() => {
          useAppStore.getState().set({ rideSaver: !saver });
          notify(t(saver ? 'ride.saverOff' : 'ride.saverOn'), 'info');
        }}
        aria-pressed={saver}
        aria-label={t('ride.saver')}
        title={t('ride.saver')}
        data-testid="ride-saver"
        sx={{ ...button, top: fromTop(80), left: 12, width: 56, ...(saver ? { bgcolor: 'text.primary', color: 'background.paper' } : { bgcolor: 'background.paper', color: 'text.primary' }) }}
      >
        <SaverIcon />
      </ButtonBase>
      {fix && !follow && (
        <ButtonBase
          onClick={() => {
            zoomTo.current = ZOOM;
            setFollow(true);
          }}
          aria-label={t('ride.follow')}
          title={t('ride.follow')}
          data-testid="ride-follow"
          sx={{ ...button, top: fromTop(80), right: 12, width: 56, bgcolor: 'primary.main', color: 'primary.contrastText' }}
        >
          <MyLocationIcon />
        </ButtonBase>
      )}
    </>
  );
}

export function RideOnMap({ map }: { map: MlMap }) {
  return useRiding() ? <Rider map={map} /> : null;
}
