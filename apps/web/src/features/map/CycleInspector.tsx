import { AddToRoute } from '../routing/AddToRoute';
import { PickSpot } from './UrbanHour';
import { useState, type ReactNode } from 'react';
import { Box, Button, Chip, Divider, IconButton, Link, Paper, SvgIcon, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { SearchBox } from '../../components/SearchBox';
import { surfaceLabel } from '@bce/geo';
import { useI18n } from '../../i18n';
import { useAppConfig, useInfrastructure } from '../../hooks/data';
import { useRoutePlanner } from '../../hooks/routePlanner';
import { fromTop } from '../../theme';
import { useAppStore } from '../../store/useAppStore';
import { POI_ICONS, googleMapsUrl, isSpot, osmUrl, type CycleDetail, type CyclePoiInfo, type CycleRouteInfo, type CycleTrailInfo, type CycleWayInfo } from './cycleLayers';

/** The clicked detail reduced to the layers that are still on. */
function useCycleDetail(): CycleDetail | null {
  const d = useAppStore((s) => s.cycleDetail);
  const routes = useAppStore((s) => s.showCycleRoutes);
  const surface = useAppStore((s) => s.showCycleSurface);
  const poi = useAppStore((s) => s.showCyclePoi);
  const spots = useAppStore((s) => s.showCycleSpots);
  const trails = useAppStore((s) => s.showCycleTrails);
  if (!d) return null;
  if (d.poi?.urban) return d;
  const shown = { routes: routes ? d.routes : [], way: surface ? d.way : null, trail: trails ? d.trail : null, poi: d.poi && (isSpot(d.poi.type) ? spots : poi) ? d.poi : null };
  return shown.routes.length || shown.way || shown.trail || shown.poi ? shown : null;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography variant="caption" sx={{ wordBreak: 'break-word' }}>{children}</Typography>
    </>
  );
}
const Rows = ({ children }: { children: ReactNode }) => (
  <Box sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.5, rowGap: 0.25 }}>{children}</Box>
);

function Routes({ routes }: { routes: CycleRouteInfo[] }) {
  const { t } = useI18n();
  return (
    <Box data-testid="cycle-detail-routes">
      <Typography variant="subtitle2">{t('cycle.routesHere', { count: routes.length })}</Typography>
      {routes.map((r, i) => (
        <Box key={i} sx={{ display: 'flex', gap: 1, alignItems: 'baseline', mt: 0.5 }}>
          <Chip size="small" variant="outlined" label={r.ref ?? t('cycle.noRef')} sx={{ fontWeight: r.ref ? 700 : 400 }} />
          <Typography variant="caption">
            {[r.name, r.network ? t(`cycle.network.${r.network}`, { defaultValue: '' }) : '', r.route === 'mtb' ? t('cycle.mtb') : ''].filter(Boolean).join(' · ')}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

function Way({ way }: { way: CycleWayInfo }) {
  const { t, lang } = useI18n();
  return (
    <Box data-testid="cycle-detail-surface">
      <Typography variant="subtitle2">{way.surface ? t(`cycle.surfaceClass.${way.class}`) : t('cycle.surfaceTitle')}</Typography>
      <Rows>
        <Row label={t('cycle.surface')}>{way.surface ? way.surface.split(';').map((s) => surfaceLabel(s.trim(), lang)).join(', ') : t('cycle.notInOsm')}</Row>
        {way.smoothness && <Row label={t('cycle.smoothness')}>{t(`cycle.smoothnessValue.${way.smoothness}`, { defaultValue: way.smoothness })}</Row>}
        {way.tracktype && <Row label={t('cycle.tracktype')}>{way.tracktype}</Row>}
        {way.bicycle && <Row label={t('cycle.bicycle')}>{t(`cycle.bicycleValue.${way.bicycle}`, { defaultValue: way.bicycle })}</Row>}
        {way.highway && <Row label="highway">{way.highway}</Row>}
      </Rows>
    </Box>
  );
}

function Trail({ trail }: { trail: CycleTrailInfo }) {
  const { t, lang } = useI18n();
  return (
    <Box data-testid="cycle-detail-trail">
      <Typography variant="subtitle2">{trail.name ?? t('cycle.trail')}</Typography>
      <Rows>
        <Row label={t('cycle.difficulty')}>{t(`cycle.difficultyValue.${trail.level}`)}{trail.scale ? `, S${trail.scale}` : ''}</Row>
        <Row label={t('cycle.surface')}>{trail.surface ? trail.surface.split(';').map((s) => surfaceLabel(s.trim(), lang)).join(', ') : t('cycle.notInOsm')}</Row>
        {trail.oneway && <Row label={t('cycle.direction')}>{t('cycle.oneway')}</Row>}
      </Rows>
    </Box>
  );
}

/** Plans the route to a bike spot: from the device location (or home), or from an address typed in. */
function GoThere({ name, position }: { name: string; position: [number, number] }) {
  const { t } = useI18n();
  const { goTo } = useRoutePlanner();
  const set = useAppStore((s) => s.set);
  const [choosing, setChoosing] = useState(false);
  const go = (from?: { name: string; position: [number, number] }) => {
    set({ tab: 'map', cycleDetail: null });
    goTo({ name, position }, from);
  };
  return (
    <>
      <Button variant="contained" onClick={() => go()} data-testid="spot-go" sx={{ mt: 1, mr: 1 }}>{t('cycle.goThere')}</Button>
      <Button onClick={() => setChoosing(!choosing)} aria-expanded={choosing} data-testid="spot-go-from" sx={{ mt: 1, mr: 1 }}>{t('cycle.goFrom')}</Button>
      {choosing && (
        <Box data-testid="spot-from" sx={{ my: 1 }}>
          <SearchBox autoFocus placeholder={t('cycle.fromAddress')} onSelect={(r) => go({ name: r.label.split(',').slice(0, 2).join(','), position: [r.lon, r.lat] })} />
        </Box>
      )}
    </>
  );
}

const BUSINESS = new Set(['restaurant', 'cafe', 'pub', 'bike_shop']);

function Poi({ poi }: { poi: CyclePoiInfo }) {
  const nearbyStairs = () => {
    const { set, fitTo } = useAppStore.getState();
    const [lon, lat] = poi.position;
    set({
      tab: 'stairs', sheet: 'half', cycleDetail: null, selectedStairId: null,
      stairOrigin: { position: poi.position, fromLocation: false, spotName: poi.name },
      stairSort: 'distance',
    });
    fitTo([lon, lat, lon, lat]);
  };
  const tripOpen = useAppStore((s) => s.tripOpen);
  const { t, lang } = useI18n();
  const type = t(`cycle.poi.${poi.type}`);
  return (
    <Box data-testid="cycle-detail-poi">
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
        <SvgIcon fontSize="small"><path d={POI_ICONS[poi.type]} /></SvgIcon>
        <Typography variant="subtitle2">{poi.name ?? type}</Typography>
      </Box>
      <Rows>
        {poi.name && <Row label={t('cycle.type')}>{type}</Row>}
        {poi.urban && (
          <>
            <Row label={t('cycle.surface')}>{t(`urban.${poi.urban.surface}`)}</Row>
            <Row label={t('urban.rating')}>{poi.urban.difficulty ? poi.urban.difficulty + '/5' : t(poi.urban.approximate ? 'urban.area' : 'urban.unknown')}</Row>
            <Row label="GPS">{poi.urban.approximate && '≈ '}{poi.position[1]}, {poi.position[0]}</Row>
          </>
        )}
        {!poi.urban && isSpot(poi.type) && <Row label={t('cycle.surface')}>{poi.surface ? poi.surface.split(';').map((s) => surfaceLabel(s.trim(), lang)).join(', ') : t('cycle.notInOsm')}</Row>}
        {(BUSINESS.has(poi.type) || poi.opening_hours) && <Row label={t('cycle.openingHours')}>{poi.opening_hours ?? t('cycle.notInOsm')}</Row>}
        {poi.type === 'bike_shop' && <Row label={t('cycle.repair')}>{t(`cycle.repairValue.${poi.repair}`, { defaultValue: poi.repair ?? t('cycle.notInOsm') })}</Row>}
      </Rows>
      {isSpot(poi.type) && !poi.urban?.approximate && !tripOpen && <GoThere key={poi.position.join()} name={poi.name ?? type} position={poi.position} />}
      {!poi.urban?.approximate && <AddToRoute name={poi.name ?? type} position={poi.position} />}
      {poi.urban && !tripOpen && (
        <>
          {poi.type === 'skatepark' && <Typography component="p" variant="caption">{t('urban.access')}</Typography>}
          <PickSpot spot={poi.urban} />
          <Button data-testid="nearby-stairs" onClick={nearbyStairs}>{t('urban.nearby')}</Button>
        </>
      )}
      {BUSINESS.has(poi.type) && poi.name && (
        <Link variant="body2" href={googleMapsUrl(poi.name, poi.position)} target="_blank" rel="noreferrer" data-testid="cycle-google-link" sx={{ display: 'inline-block', mt: 0.75 }}>
          {t('cycle.googleMaps')}
        </Link>
      )}
    </Box>
  );
}

/** Body of the detail; also shown inside the detail of a city record that lies on the same way. */
export function CycleDetailBody() {
  const { t } = useI18n();
  const d = useCycleDetail();
  if (!d) return null;
  const osm = osmUrl(d.poi?.osm);
  return (
    <Box data-testid="cycle-detail" sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      {d.poi && <Poi poi={d.poi} />}
      {d.routes.length > 0 && <Routes routes={d.routes} />}
      {d.trail && <Trail trail={d.trail} />}
      {d.way && <Way way={d.way} />}
      <Typography variant="caption" color="text.secondary">
        {d.poi?.urban ? (d.poi.urban.source ? (
          <Link href={d.poi.urban.source} target="_blank" rel="noreferrer">
            {t(d.poi.urban.approximate ? 'urban.source' : 'urban.photo')}
          </Link>
        ) : t('urban.local')) : t('cycle.source')}
        {osm && (
          <>
            {' · '}
            <Link href={osm} target="_blank" rel="noreferrer">{t('cycle.osmLink')}</Link>
          </>
        )}
      </Typography>
    </Box>
  );
}

/** The OSM part inside the detail of a city record, above its raw attributes. */
export function CycleDetailSection() {
  const d = useCycleDetail();
  if (!d) return null;
  return (
    <>
      <Divider sx={{ my: 1 }} />
      <CycleDetailBody />
      <Divider sx={{ my: 1 }} />
    </>
  );
}

/** Panel for a clicked route, way or stop when no city record is selected. */
export function CycleInspector() {
  const { t } = useI18n();
  const d = useCycleDetail();
  const set = useAppStore((s) => s.set);
  const selected = useAppStore((s) => s.selectedFeatureId);
  const { data } = useInfrastructure();
  const weather = useAppConfig().data?.weather.available; // its chip has the corner
  if (!d || data?.data.features.some((f) => f.properties.id === selected)) return null;
  return (
    <Paper
      data-testid="cycle-inspector"
      elevation={6}
      sx={{ position: 'absolute', top: fromTop(weather ? 56 : 12), left: 12, width: 330, maxWidth: 'calc(100% - 80px)', maxHeight: '60%', overflow: 'auto', zIndex: 3, p: 1.5, pr: 5 }}
    >
      <IconButton size="small" aria-label={t('feature.close')} onClick={() => set({ cycleDetail: null })} sx={{ position: 'absolute', top: 6, right: 6 }}>
        <CloseIcon fontSize="small" />
      </IconButton>
      <CycleDetailBody />
    </Paper>
  );
}
