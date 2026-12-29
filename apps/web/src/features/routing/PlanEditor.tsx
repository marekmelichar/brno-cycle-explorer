import { useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Collapse, FormControlLabel, IconButton, List, ListItem, MenuItem, Slider, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import RouteIcon from '@mui/icons-material/Route';
import UndoIcon from '@mui/icons-material/Undo';
import { EXAMPLE_ROUTE, type RideType, type RoutePreference } from '@bce/shared';
import { SearchBox } from '../../components/SearchBox';
import { ViaSpots } from './ViaSpots';
import { useNotify } from '../../components/Notifier';
import { useAppConfig } from '../../hooks/data';
import { useRoutePlanner } from '../../hooks/routePlanner';
import { useLocationStart } from '../../hooks/usePlanSharing';
import { useI18n } from '../../i18n';
import { LOOP_KM } from '../../services/rideDay';
import { linesBounds } from '../../services/geometry';
import { openSavedRoute } from '../../services/savedRoutes';
import { engineLabel, enginesDescription } from '../../services/variant';
import { hasEnd, isLoopPlan, newWaypointId, useAppStore } from '../../store/useAppStore';

const RIDE_TYPES: RideType[] = ['leisure', 'urban', 'ebike', 'sport'];
const PREFS: RoutePreference[] = ['max_paths', 'min_roads', 'min_climb', 'shortest'];
const ICON_BUTTON = { width: 40, height: 44 } as const;

function Points() {
  const s = useAppStore();
  const { t } = useI18n();
  const last = s.waypoints.length - 1;
  const end = hasEnd(s) ? last : -1;
  return (
    <Box>
      <Typography variant="overline" color="text.secondary" component="h2">{t('planner.points')}</Typography>
      {s.waypoints.length === 0 && <Typography variant="body2" color="text.secondary">{t('planner.pointsEmpty')}</Typography>}
      <List disablePadding data-testid="waypoint-list">
        {s.waypoints.map((w, i) => (
          <ListItem key={w.id} disablePadding sx={{ minHeight: 48 }}>
            <Chip
              size="small"
              label={i === 0 ? t('wp.start') : i === end ? t('wp.end') : i}
              sx={{ mr: 1, bgcolor: i === 0 ? '#15803d' : i === end ? '#c81e1e' : '#0369a1', color: '#fff', minWidth: 28 }}
            />
            <TextField
              variant="standard"
              value={w.name}
              onChange={(e) => s.set({ waypoints: s.waypoints.map((x) => (x.id === w.id ? { ...x, name: e.target.value, autoName: false } : x)) })}
              inputProps={{ 'aria-label': t('planner.pointName', { n: i + 1 }) }}
              fullWidth
              sx={{ '& input': { py: 1.25 } }}
            />
            <IconButton sx={ICON_BUTTON} aria-label={t('planner.up')} disabled={i === 0} onClick={() => s.reorderWaypoint(i, i - 1)}><ArrowUpwardIcon fontSize="small" /></IconButton>
            <IconButton sx={ICON_BUTTON} aria-label={t('planner.down')} disabled={i === last} onClick={() => s.reorderWaypoint(i, i + 1)}><ArrowDownwardIcon fontSize="small" /></IconButton>
            <IconButton sx={ICON_BUTTON} aria-label={t('planner.removePoint')} onClick={() => s.removeWaypoint(w.id)}><DeleteOutlineIcon fontSize="small" /></IconButton>
          </ListItem>
        ))}
      </List>
    </Box>
  );
}

/** Loop, ride type, preference and engine: set once, so folded with the current choice in the title. */
function Options() {
  const s = useAppStore();
  const { t } = useI18n();
  const { data: config } = useAppConfig();
  const [open, setOpen] = useState(false);
  const engines = config?.routing.engines ?? [];
  const engine = engines.some((e) => e.id === s.engine) ? s.engine : config?.routing.defaultEngine ?? null;
  const changed = { candidates: [], routeDirty: true };
  return (
    <Box>
      <Button
        fullWidth
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="plan-options"
        endIcon={open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
        data-testid="plan-options-toggle"
        sx={{ minHeight: 48, px: 0, justifyContent: 'space-between', textAlign: 'left' }}
      >
        {t(`planner.ride.${s.rideType}`)}, {t(`planner.pref.${s.preference}`).toLowerCase()}
      </Button>
      <Collapse in={open} id="plan-options">
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField select fullWidth label={t('planner.rideType')} value={s.rideType} onChange={(e) => s.set({ rideType: e.target.value as RideType, ...changed })} data-testid="ride-type">
            {RIDE_TYPES.map((r) => <MenuItem key={r} value={r}>{t(`planner.ride.${r}`)}</MenuItem>)}
          </TextField>
          <TextField select fullWidth label={t('planner.preference')} value={s.preference} onChange={(e) => s.set({ preference: e.target.value as RoutePreference, ...changed })} data-testid="preference">
            {PREFS.map((r) => <MenuItem key={r} value={r}>{t(`planner.pref.${r}`)}</MenuItem>)}
          </TextField>
          {engines.length > 1 && (
            <TextField select fullWidth label={t('planner.engine')} value={engine ?? ''} onChange={(e) => s.set({ engine: e.target.value, ...changed })} data-testid="engine-select">
              {engines.map((e) => <MenuItem key={e.id} value={e.id}>{engineLabel(e, t)}</MenuItem>)}
            </TextField>
          )}
          <Typography variant="body2" color="text.secondary">{t('planner.howTip', { desc: enginesDescription(config, t) })}</Typography>
        </Stack>
      </Collapse>
    </Box>
  );
}

function AutoEditor() {
  const s = useAppStore();
  const notify = useNotify();
  const { t } = useI18n();
  const { data: config } = useAppConfig();
  const { calculate } = useRoutePlanner();
  const locationStart = useLocationStart();
  const routingAvailable = !!config?.routing.available;

  const loadExample = () => {
    const wps = EXAMPLE_ROUTE.waypoints.map((w) => ({ id: newWaypointId(), position: w.position, name: w.name }));
    s.set({ plannerMode: 'auto', planEdit: false, waypoints: wps, roundTrip: false, candidates: [], selectedCandidateId: null, manualLine: [], routeDirty: false });
    const b = linesBounds([wps.map((w) => w.position)]);
    if (b) s.fitTo(b);
    if (routingAvailable) calculate(wps);
    else notify(t('planner.exampleNoRouting'), 'warning');
  };

  return (
    <>
      {config && !routingAvailable && <Alert severity="warning">{t('planner.notConfigured', { desc: enginesDescription(config, t) })}</Alert>}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <SearchBox size="medium" placeholder={t('planner.addSearch')} onSelect={(r) => s.addWaypoint([r.lon, r.lat], r.label.split(',').slice(0, 2).join(','))} />
        </Box>
        <Tooltip title={locationStart.locating ? t('planner.locating') : t('planner.myLocationTip')}>
          <span>
            <IconButton aria-label={t('planner.myLocationTip')} onClick={locationStart.start} disabled={locationStart.locating} data-testid="location-start" sx={{ width: 48, height: 48 }}>
              {locationStart.locating ? <CircularProgress size={20} /> : <MyLocationIcon />}
            </IconButton>
          </span>
        </Tooltip>
      </Box>
      <Points />
      <FormControlLabel
        sx={{ minHeight: 48 }}
        control={<Switch checked={s.roundTrip} onChange={(e) => s.set({ roundTrip: e.target.checked, planEdit: true, candidates: [], routeDirty: true })} />}
        label={t('planner.roundTrip')}
      />
      {s.roundTrip && (
        <Box data-testid="loop-length">
          <Typography variant="body2" id="loop-length-label">{t('planner.loopLength', { km: s.targetKm })}</Typography>
          <Box sx={{ px: 1 }}>
            <Slider min={LOOP_KM.min} max={LOOP_KM.max} step={1} value={s.targetKm} onChange={(_, v) => s.set({ targetKm: v as number })} onChangeCommitted={() => s.set({ candidates: [], routeDirty: true })} aria-labelledby="loop-length-label" />
          </Box>
          <Typography variant="body2" color="text.secondary">{!s.waypoints.length || isLoopPlan(s) ? t(s.waypoints.length > 1 ? 'planner.loopHintVia' : 'planner.loopHintOne') : t('planner.loopHintMany')}</Typography>
        </Box>
      )}
      <ViaSpots />
      <Options />
      <Button onClick={loadExample} data-testid="load-example" sx={{ minHeight: 48, justifyContent: 'flex-start', px: 0, textAlign: 'left' }}>
        {t('planner.example', { name: EXAMPLE_ROUTE.name })}
      </Button>
    </>
  );
}

function ManualEditor() {
  const s = useAppStore();
  const notify = useNotify();
  const { t } = useI18n();
  const analyse = () => {
    if (s.manualLine.length < 2) {
      notify(t('planner.needTwoManual'), 'info');
      return;
    }
    s.set({
      activeRoute: { kind: 'manual', name: t('planner.manualName'), lines: [s.manualLine], elevations: null },
      selectedSectionId: null,
      analysisOpen: false, // planner: map first, section table on demand
      candidates: [],
      selectedCandidateId: null,
    });
  };
  return (
    <>
      <Alert severity="info" variant="outlined">
        {t('planner.manualInfoA')}
        <b>{t('planner.manualInfoB')}</b>
        {t('planner.manualInfoC')}
      </Alert>
      <Typography variant="body2">{t('planner.vertices', { n: s.manualLine.length })}</Typography>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ '& .MuiButton-root': { minHeight: 48 } }}>
        <Button variant="contained" onClick={analyse} disabled={s.manualLine.length < 2}>{t('planner.analyseSketch')}</Button>
        <Button startIcon={<UndoIcon />} onClick={() => s.set({ manualLine: s.manualLine.slice(0, -1) })} disabled={!s.manualLine.length}>{t('planner.undo')}</Button>
        <Button color="error" onClick={() => s.set({ manualLine: [], activeRoute: s.activeRoute?.kind === 'manual' ? null : s.activeRoute })} disabled={!s.manualLine.length}>{t('planner.clear')}</Button>
      </Stack>
    </>
  );
}

function SavedRoutes() {
  const saved = useAppStore((s) => s.savedRoutes);
  const remove = useAppStore((s) => s.deleteSavedRoute);
  const { t } = useI18n();
  if (!saved.length) return null;
  return (
    <Box>
      <Typography variant="overline" color="text.secondary" component="h2">{t('planner.savedRoutes')}</Typography>
      <List disablePadding>
        {saved.map((r) => (
          <ListItem key={r.id} disablePadding>
            <Button sx={{ flex: 1, minWidth: 0, minHeight: 48, px: 0, justifyContent: 'flex-start', textAlign: 'left' }} onClick={() => openSavedRoute(r)}>{r.name}</Button>
            <IconButton sx={{ width: 48, height: 48 }} aria-label={t('planner.deleteSaved')} onClick={() => remove(r.id)}><DeleteOutlineIcon fontSize="small" /></IconButton>
          </ListItem>
        ))}
      </List>
    </Box>
  );
}

/** Points and options of the plan. Shown until there is something to route, and on "Upravit". */
export function PlanEditor() {
  const mode = useAppStore((s) => s.plannerMode);
  const set = useAppStore((s) => s.set);
  const { t } = useI18n();
  return (
    <Stack spacing={1.5} sx={{ px: 2, pb: 2 }} data-testid="plan-editor">
      {mode === 'auto' ? <AutoEditor /> : <ManualEditor />}
      <ToggleButtonGroup exclusive fullWidth value={mode} onChange={(_, v) => v && set({ plannerMode: v })} aria-label={t('planner.mode')} sx={{ '& .MuiToggleButton-root': { minHeight: 48, gap: 0.75 } }}>
        <ToggleButton value="auto"><RouteIcon fontSize="small" /> {t('planner.modeAuto')}</ToggleButton>
        <ToggleButton value="manual"><UndoIcon fontSize="small" sx={{ transform: 'scaleX(-1)' }} /> {t('planner.modeManual')}</ToggleButton>
      </ToggleButtonGroup>
      <SavedRoutes />
    </Stack>
  );
}
