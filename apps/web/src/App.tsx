import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Box, IconButton, Paper, Typography, useMediaQuery } from '@mui/material';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { PanelHeader } from './components/PanelHeader';
import { useI18n } from './i18n';
import { MapView } from './features/map/MapView';
import { HomePanel } from './features/home/HomePanel';
import { MenuPanel } from './features/menu/MenuPanel';
import { usePlanStatus } from './features/routing/usePlanStatus';
import { PlannerPanel } from './features/routing/PlannerPanel';
import { GpxPanel } from './features/gpx/GpxPanel';
import { AnalysisPanel } from './features/gpx/AnalysisPanel';
import { RidesPanel } from './features/rides/RidesPanel';
import { useOpenRide } from './hooks/useRides';
import { StairsPanel } from './features/stairs/StairsPanel';
import { SettingsDialog } from './components/SettingsDialog';
import { UpdateNotice } from './components/UpdateNotice';
import { SourcesDialog } from './components/SourcesDialog';
import { useAppStore, type SidebarTab } from './store/useAppStore';
import { useGpxImport } from './hooks/useRouteActions';
import { useActiveAnalysis } from './hooks/data';
import { RouteSummaryBar } from './components/RouteSummaryBar';
import { SidebarToggle } from './components/SidebarToggle';
import { SidebarResizer } from './components/SidebarResizer';
import { useRideRecovery, useRiding } from './hooks/useRide';
import { useTripOpen } from './hooks/useTrip';
import { RidePanel } from './features/ride/RidePanel';
import { TripHeader, TripPanel, TripProfilePanel } from './features/trip/TripPanel';
import { useFullscreen } from './services/fullscreen';
import { useOfflineNotice } from './services/offline';
import { useSharedPlanImport } from './hooks/usePlanSharing';

const TITLES = { menu: 'menu.title', gpx: 'tabs.gpx', stairs: 'tabs.stairs', rides: 'rides.title' } as const;

function PanelContent({ tab }: { tab: SidebarTab }) {
  return (
    <>
      {tab === 'map' && <HomePanel />}
      {tab === 'planner' && <PlannerPanel />}
      {tab === 'menu' && <MenuPanel />}
      {tab === 'gpx' && <GpxPanel />}
      {tab === 'stairs' && <StairsPanel />}
      {tab === 'rides' && <RidesPanel />}
    </>
  );
}

/** Back, title and one line of status; home and the route screen have a heading of their own. */
function Header({ tab, children }: { tab: Exclude<SidebarTab, 'map'>; children?: ReactNode }) {
  const { t } = useI18n();
  const back = useAppStore((s) => s.back);
  const plan = usePlanStatus();
  const planner = tab === 'planner';
  const { data: ride } = useOpenRide();
  return (
    <PanelHeader
      title={planner ? plan.title : ride?.name ?? t(TITLES[tab])}
      status={planner && <Typography noWrap color="text.secondary" role="status" data-testid="planner-status" sx={{ fontSize: 16, lineHeight: 1.2 }}>{plan.status}</Typography>}
      onBack={back}
    >
      {children}
    </PanelHeader>
  );
}

/** The panel changed under a keyboard or screen reader user: continue in the new one, not at the top of the page. */
function usePanelFocus(panel: string) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef(panel);
  useEffect(() => {
    if (last.current === panel) return;
    last.current = panel;
    if (!document.activeElement || document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
  }, [panel]);
  return ref;
}

function useWindowDrop() {
  const importGpx = useGpxImport();
  const [dragging, setDragging] = useState(false);
  return {
    dragging,
    handlers: {
      onDragOver: (e: React.DragEvent) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      },
      onDragLeave: (e: React.DragEvent) => {
        // moving between elements of the app is a leave, too; null = out of the window
        if (!e.relatedTarget) setDragging(false);
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) importGpx(f);
      },
    },
  };
}

function DropOverlay() {
  const { t } = useI18n();
  return (
    <Box sx={{ position: 'absolute', inset: 0, zIndex: 10, bgcolor: 'action.selected', border: '3px dashed', borderColor: 'secondary.main', display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
      <Paper sx={{ px: 3, py: 2, fontWeight: 600 }}>{t('app.dropGpx')}</Paper>
    </Box>
  );
}

export function App() {
  const { t } = useI18n();
  const desktop = useMediaQuery('(min-width:900px)');
  const tab = useAppStore((s) => s.tab);
  const sheet = useAppStore((s) => s.sheet);
  const sidebarWidth = useAppStore((s) => s.sidebarWidth);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const setSheet = (v: 'peek' | 'half' | 'full') => useAppStore.getState().set({ sheet: v });
  const trip = useTripOpen();
  const riding = useRiding();
  const hasSummary = !!useActiveAnalysis();
  // home and the route screen start with their own content, under a row with the handle only
  const plain = !trip && tab === 'map';
  // the planner says the length in its header
  const summary = hasSummary && (trip || (tab !== 'planner' && tab !== 'rides'));
  // collapsed sheet = first row [+ route summary]
  const peekHeight = (plain ? 44 : 60) + (summary ? 44 : 0);
  const halfHeight = tab === 'menu' && !trip ? '64%' : '52%';
  // sections of the route: always for a file, on demand for a plan, never over other panels
  const sections = useAppStore((s) => s.tab === 'gpx' || (s.tab === 'planner' && s.activeRoute?.kind !== 'gpx' && (s.planDetails || s.selectedSectionId !== null)));
  const rideDetail = useAppStore((s) => s.tab === 'rides' && s.rideOpen !== null);
  const panelKey = riding ? 'ride' : trip ? 'trip' : rideDetail ? 'rides-detail' : tab;
  const panelRef = usePanelFocus(panelKey);
  // whatever was opened belongs to the panel: show it
  const shownPanel = useRef(panelKey);
  useEffect(() => {
    if (shownPanel.current === panelKey) return;
    shownPanel.current = panelKey;
    useAppStore.getState().set({ sidebarOpen: true });
  }, [panelKey]);
  useEffect(() => {
    if (riding) return; // the ride panel sets its own height
    // keep the map's bottom controls (scale, attribution) above the sheet; a full one leaves no room
    document.documentElement.style.setProperty('--bce-sheet-peek', sheet === 'half' ? halfHeight : `${peekHeight}px`);
    // the same for boxes that open over the map: a percentage would be of their own parent
    document.documentElement.style.setProperty('--bce-sheet-height', sheet === 'half' ? halfHeight.replace('%', 'dvh') : `${peekHeight}px`);
  }, [peekHeight, halfHeight, sheet, riding]);
  const drop = useWindowDrop();
  useSharedPlanImport();
  useRideRecovery();
  useFullscreen();
  useOfflineNotice();
  const move = (v: 'peek' | 'half' | 'full') => (e: MouseEvent) => {
    e.stopPropagation();
    setSheet(v);
  };
  const sheetButtons = (
    <>
      {sheet !== 'peek' && (
        <IconButton aria-label={t('app.collapsePanel')} onClick={move('peek')} sx={{ width: 44, height: 44, color: 'text.primary' }}>
          <ExpandMoreIcon />
        </IconButton>
      )}
      {sheet !== 'full' && (
        <IconButton aria-label={t('app.expandPanel')} onClick={move(sheet === 'peek' ? 'half' : 'full')} sx={{ width: 44, height: 44, color: 'text.primary' }}>
          <ExpandLessIcon />
        </IconButton>
      )}
    </>
  );

  return (
    <Box sx={{ position: 'relative', height: '100dvh', display: 'flex', flexDirection: 'column', bgcolor: 'background.default', overflow: 'hidden' }} {...drop.handlers}>
      {drop.dragging && <DropOverlay />}
      {desktop ? (
        <Box sx={{ flex: 1, display: 'flex', minHeight: 0 }}>
          <Box component="aside" id="sidebar" data-testid="sidebar" sx={{ width: sidebarWidth, flexShrink: 0, position: 'relative', borderRight: '1px solid', borderColor: 'divider', display: sidebarOpen ? 'flex' : 'none', flexDirection: 'column', bgcolor: 'background.paper' }}>
            {trip && !riding ? <TripHeader /> : !trip && tab !== 'map' && <Header tab={tab} />}
            <Box key={panelKey} ref={panelRef} tabIndex={-1} id="sidebar-panel" sx={{ flex: 1, overflow: 'auto', '&:focus': { outline: 'none' } }}>
              {riding ? <RidePanel /> : trip ? <TripPanel /> : <PanelContent tab={tab} />}
            </Box>
            <SidebarResizer />
          </Box>
          <Box component="main" sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <Box sx={{ flex: 1, position: 'relative', minHeight: 0 }}>
              <MapView />
              <SidebarToggle />
            </Box>
            {riding ? null : trip ? <TripProfilePanel /> : sections && <AnalysisPanel />}
          </Box>
        </Box>
      ) : (
        <Box component="main" sx={{ flex: 1, position: 'relative', minHeight: 0 }}>
          <MapView />
          <Paper
            elevation={12}
            data-testid={riding ? 'ride-sheet' : 'bottom-sheet'}
            sx={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: riding ? 'auto' : sheet === 'peek' ? peekHeight : sheet === 'half' ? halfHeight : '88%',
              transition: 'height .25s ease',
              // not 0: with a fully square sheet Chromium without a GPU drops the map canvas above it
              borderRadius: '2px 2px 0 0',
              border: '1px solid var(--bce-edge)',
              display: 'flex',
              flexDirection: 'column',
              zIndex: 4,
              pb: 'env(safe-area-inset-bottom)',
            }}
          >
            {riding ? null : plain ? (
              <Box sx={{ display: 'flex', alignItems: 'center', height: 44, px: 0.5, cursor: 'pointer', flexShrink: 0 }} onClick={() => setSheet(sheet === 'peek' ? 'half' : sheet === 'half' ? 'full' : 'peek')}>
                <Box sx={{ width: sheet === 'half' ? 88 : 44 }} />
                <Box sx={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
                  <Box sx={{ width: 40, height: 4, bgcolor: 'text.secondary' }} />
                </Box>
                {sheetButtons}
              </Box>
            ) : (
              <Box onClick={() => sheet === 'peek' && setSheet('half')} sx={{ flexShrink: 0 }}>
                {trip ? <TripHeader>{sheetButtons}</TripHeader> : <Header tab={tab as Exclude<SidebarTab, 'map'>}>{sheetButtons}</Header>}
              </Box>
            )}
            {!riding && sheet === 'peek' && summary && <RouteSummaryBar onOpen={() => setSheet('half')} />}
            <Box key={panelKey} ref={panelRef} tabIndex={-1} id="sidebar-panel" sx={{ flex: 1, overflow: 'auto', minHeight: 0, '&:focus': { outline: 'none' } }}>
              {riding ? <RidePanel /> : trip ? <TripPanel /> : <PanelContent tab={tab} />}
              {!trip && sections && <AnalysisPanel />}
            </Box>
          </Paper>
        </Box>
      )}
      <SettingsDialog />
      <SourcesDialog />
      <UpdateNotice />
    </Box>
  );
}
