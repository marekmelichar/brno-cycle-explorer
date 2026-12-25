import { useMemo, useRef } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import DownloadIcon from '@mui/icons-material/Download';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong';
import EditRoadIcon from '@mui/icons-material/EditRoad';
import { elevationStats } from '@bce/geo';
import { useActiveAnalysis, useInfrastructure } from '../../hooks/data';
import { useAppStore } from '../../store/useAppStore';
import { useExportGpx, useGpxImport } from '../../hooks/useRouteActions';
import { RouteStats } from '../../components/RouteStats';
import { linesBounds } from '../../services/geometry';
import { useI18n } from '../../i18n';
import { gpxWarningText } from '../../i18n/format';
import { FONT_HEAD } from '../../theme';

/** File picker; before the first file also a place to drop one (the whole map takes dropped files as well). */
function GpxPicker({ another }: { another: boolean }) {
  const { t } = useI18n();
  const importGpx = useGpxImport();
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <Box>
      <Button variant={another ? 'outlined' : 'contained'} fullWidth startIcon={<UploadFileIcon />} onClick={() => inputRef.current?.click()} data-testid="gpx-pick" sx={{ minHeight: another ? 48 : 56, fontSize: 16 }}>
        {t(another ? 'gpxPanel.pickAnother' : 'gpxPanel.pick')}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept=".gpx,application/gpx+xml,application/xml,text/xml"
        hidden
        data-testid="gpx-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importGpx(f);
          e.target.value = '';
        }}
      />
    </Box>
  );
}

export function GpxPanel() {
  const { t } = useI18n();
  const gpx = useAppStore((s) => s.gpx);
  const active = useAppStore((s) => s.activeRoute);
  const set = useAppStore((s) => s.set);
  const fitTo = useAppStore((s) => s.fitTo);
  const analysis = useActiveAnalysis();
  const openTrip = useAppStore((s) => s.openTrip);
  const exportGpx = useExportGpx();
  const { data: infra } = useInfrastructure();
  const isGpx = active?.kind === 'gpx';
  const elev = useMemo(() => (isGpx && active?.elevations ? elevationStats(active.elevations) : null), [isGpx, active]);

  const useInPlanner = () => {
    if (!gpx) return;
    const line = gpx.segments.flat().map((p) => [p.lon, p.lat] as [number, number]);
    const step = Math.max(1, Math.ceil(line.length / 400));
    const simplified = line.filter((_, i) => i % step === 0 || i === line.length - 1);
    set({ plannerMode: 'manual', manualLine: simplified, tab: 'planner', candidates: [], selectedCandidateId: null });
  };

  const showOnMap = () =>
    gpx &&
    set({
      activeRoute: {
        kind: 'gpx',
        name: gpx.name ?? gpx.fileName,
        lines: gpx.segments.map((s) => s.map((p) => [p.lon, p.lat] as [number, number])),
        elevations: gpx.segments.flat().map((p) => p.ele),
      },
      selectedSectionId: null,
    });
  const big = { minHeight: 56, fontFamily: FONT_HEAD, fontWeight: 800, fontSize: 24 } as const;

  return (
    <Stack spacing={1.5} sx={{ px: 2, pb: 2 }}>
      {!gpx && (
        <>
          <GpxPicker another={false} />
          <Typography color="text.secondary">{t('gpxPanel.intro')}</Typography>
        </>
      )}
      {infra && infra.data.features.length === 0 && <Alert severity="warning">{t('gpxPanel.noData')}</Alert>}
      {gpx && (
        <>
          <Box>
            <Typography variant="h5" component="h2" data-testid="gpx-name" sx={{ overflowWrap: 'anywhere' }}>{gpx.name ?? gpx.fileName}</Typography>
            <Typography variant="caption" color="text.secondary">
              {t('gpxPanel.info', { file: gpx.fileName, valid: gpx.stats.validPointCount, segments: gpx.stats.segmentCount })}
              {gpx.stats.invalidPointCount > 0 && t('gpxPanel.skipped', { count: gpx.stats.invalidPointCount })}
            </Typography>
          </Box>
          {gpx.warnings.length > 0 && (
            <Alert severity="warning" variant="outlined">
              {gpx.warnings.map((w) => <div key={w.code}>{gpxWarningText(w, t)}</div>)}
            </Alert>
          )}
          {!isGpx && <Typography color="text.secondary">{t('gpxPanel.otherOnMap')}</Typography>}
          {isGpx ? (
            <Button variant="contained" fullWidth endIcon={<ArrowForwardIcon />} onClick={openTrip} data-testid="gpx-trip" sx={big}>{t('planner.openTrip')}</Button>
          ) : (
            <Button variant="contained" fullWidth onClick={showOnMap} sx={big}>{t('gpxPanel.show')}</Button>
          )}
          {isGpx && analysis && <RouteStats analysis={analysis} elevation={elev} />}
          {isGpx && !elev && <Typography variant="caption" color="text.secondary">{t('gpxPanel.noElevation')}</Typography>}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', mx: '-8px !important', '& .MuiButton-root': { px: 1, minHeight: 48 } }}>
            {isGpx && <Button startIcon={<CenterFocusStrongIcon />} onClick={() => { const b = linesBounds(active.lines); if (b) fitTo(b); }}>{t('gpxPanel.zoom')}</Button>}
            {isGpx && <Button startIcon={<DownloadIcon />} onClick={exportGpx} data-testid="gpx-export">{t('gpxPanel.export')}</Button>}
            <Button startIcon={<EditRoadIcon />} onClick={useInPlanner}>{t('gpxPanel.usePlanner')}</Button>
            <Button startIcon={<DeleteOutlineIcon />} onClick={() => set({ gpx: null, activeRoute: isGpx ? null : active, selectedSectionId: null })}>{t('gpxPanel.remove')}</Button>
          </Box>
          <GpxPicker another />
        </>
      )}
    </Stack>
  );
}
