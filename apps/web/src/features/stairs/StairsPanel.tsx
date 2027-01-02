import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Card,
  CircularProgress,
  IconButton,
  Link,
  Slider,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import DirectionsBikeIcon from '@mui/icons-material/DirectionsBike';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import type { Stair } from '@bce/shared';
import { surfaceLabel } from '@bce/geo';
import { Fold } from '../../components/Fold';
import { SwitchRow } from '../../components/SwitchRow';
import { FONT, FONT_HEAD } from '../../theme';
import { AddToRoute } from '../routing/AddToRoute';
import { StartElsewhere } from '../routing/StartElsewhere';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { usePlanToStair, stairTarget, useStairs, useStepsLabel } from '../../hooks/useStairs';
import { fmtDate, fmtDistance } from '../../services/format';
import { linesBounds } from '../../services/geometry';
import { mapCenter } from '../../services/mapHandle';

const LIST_LIMIT = 60;
const STAIR_COLOR = '#d21fd2';

export function StairsPanel() {
  const { t, lang } = useI18n();
  const view = useStairs();
  const filters = useAppStore((s) => s.stairFilters);
  const sort = useAppStore((s) => s.stairSort);
  const origin = useAppStore((s) => s.stairOrigin);
  const selectedId = useAppStore((s) => s.selectedStairId);
  const set = useAppStore((s) => s.set);
  const fitTo = useAppStore((s) => s.fitTo);
  const stepsLabel = useStepsLabel();
  const [locating, setLocating] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const selected = view.all.find((s) => s.id === selectedId) ?? null;

  const setFilters = (p: Partial<typeof filters>) => set({ stairFilters: { ...filters, ...p } });

  const sortByDistance = () => {
    set({ stairSort: 'distance' });
    const fallback = () => {
      const c = mapCenter();
      if (c) set({ stairOrigin: { position: c, fromLocation: false } });
    };
    if (!('geolocation' in navigator)) return fallback();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        set({ stairOrigin: { position: [pos.coords.longitude, pos.coords.latitude], fromLocation: true } });
      },
      () => {
        setLocating(false);
        fallback();
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 },
    );
  };

  const select = (s: Stair) => {
    // phone: lower the sheet so the stairs are visible on the map, then show the detail
    set({ selectedStairId: s.id, ...(window.matchMedia?.('(max-width:899px)').matches ? { sheet: 'half' as const } : {}) });
    requestAnimationFrame(() => document.querySelector('[data-testid="stair-detail"]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    const b = linesBounds(s.lines);
    if (b) fitTo(b);
  };

  const meta = view.data?.meta;
  return (
    <Stack spacing={1.5} sx={{ px: 2, pb: 2 }} data-testid="stairs-panel">
      {selected ? (
        <StairDetail
          stair={selected}
          distance={origin ? view.list.find((x) => x.stair.id === selected.id)?.distance ?? null : null}
          tileData={view.mode === 'tiles'}
          onClose={() => set({ selectedStairId: null })}
        />
      ) : (
        <Typography>{t('stairs.intro')} {t('stairs.safety')}</Typography>
      )}
      {view.mode !== 'osm' && (
        <Box data-testid="stairs-source">
          {view.pending ? (
            <Alert severity="info" icon={<CircularProgress size={16} />}>{t('stairs.sourcePending')}</Alert>
          ) : (
            <Alert severity="warning" data-testid="stairs-fallback">{t('stairs.sourceTiles')}</Alert>
          )}
        </Box>
      )}

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <ToggleButtonGroup exclusive fullWidth value={sort} onChange={(_, v) => (v === 'distance' ? sortByDistance() : v && set({ stairSort: v }))} aria-label={t('stairs.sortLabel')} sx={{ '& .MuiToggleButton-root': { minHeight: 48 } }}>
          <ToggleButton value="size">{t('stairs.sortSize')}</ToggleButton>
          <ToggleButton value="distance" data-testid="stairs-sort-distance">{t('stairs.sortDistance')}</ToggleButton>
        </ToggleButtonGroup>
        {locating && <CircularProgress size={18} />}
      </Box>
      {sort === 'distance' && origin && (
        <Typography variant="caption" color="text.secondary">{origin.spotName ? t('urban.from', { name: origin.spotName }) : origin.fromLocation ? t('stairs.originLocation') : t('stairs.originMap')}</Typography>
      )}

      <Box sx={{ mx: '-16px !important', borderBottom: '1px solid', borderColor: 'divider' }}>
        <Fold id="stairs-filters" title={t('stairs.filters')} open={filtersOpen} onToggle={() => setFiltersOpen(!filtersOpen)} testid="stairs-filters-toggle">
          <Box sx={{ px: 2, pb: 1 }}>
            <Typography id="stairs-min-label" color={view.mode === 'osm' ? 'text.primary' : 'text.disabled'}>
              {filters.minSteps > 0 ? t('stairs.minSteps', { n: filters.minSteps }) : t('stairs.minStepsAny')}
            </Typography>
            <Box sx={{ px: 1 }}>
              <Slider min={0} max={80} step={5} value={filters.minSteps} disabled={view.mode !== 'osm'} onChange={(_, v) => setFilters({ minSteps: v as number })} aria-labelledby="stairs-min-label" />
            </Box>
            {view.mode !== 'osm' && <Typography variant="caption" color="text.secondary">{t('stairs.minStepsTilesOff')}</Typography>}
            <SwitchRow label={t('stairs.outdoorOnly')} checked={filters.outdoorOnly} onChange={(v) => setFilters({ outdoorOnly: v })} />
            <SwitchRow label={t('stairs.hideNoBicycle')} checked={filters.hideNoBicycle} onChange={(v) => setFilters({ hideNoBicycle: v })} />
          </Box>
        </Fold>
      </Box>
      <Typography variant="overline" color="text.secondary" data-testid="stairs-count">
        {t('stairs.count', { shown: Math.min(view.list.length, LIST_LIMIT), total: view.list.length })}
      </Typography>
      {view.list.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          {view.mode === 'tiles' ? t('stairs.emptyTiles') : t('stairs.empty')}
        </Typography>
      )}
      <Box data-testid="stairs-list" sx={{ mx: '-16px !important' }}>
        {view.list.slice(0, LIST_LIMIT).map(({ stair: s, distance }) => (
          <ButtonBase
            key={s.id}
            onClick={() => select(s)}
            aria-pressed={s.id === selectedId}
            data-testid="stair-item"
            sx={{ fontFamily: FONT, display: 'flex', width: '100%', minHeight: 60, px: 2, py: 0.75, gap: 1.5, textAlign: 'left', borderTop: '1px solid', borderColor: 'divider', bgcolor: s.id === selectedId ? 'var(--bce-tint)' : 'transparent', '&:hover': { bgcolor: s.id === selectedId ? 'var(--bce-tint)' : 'action.hover' }, '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 } }}
          >
            <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
              <Box component="span" sx={{ display: 'block', fontSize: 16, fontWeight: 700, lineHeight: 1.25 }}>
                {s.name ?? t('stairs.unnamed')}
                {stepsLabel(s) && ` · ${stepsLabel(s)}`}
              </Box>
              <Box component="span" sx={{ display: 'block', fontSize: 15, lineHeight: 1.3, color: 'text.secondary' }}>
                {[s.drop !== null && t('stairs.drop', { m: s.drop.toLocaleString() }), t('stairs.length', { d: fmtDistance(s.length) }), s.surface && surfaceLabel(s.surface, lang), s.bicycle === 'no' && t('stairs.noBicycle')].filter(Boolean).join(', ')}
              </Box>
            </Box>
            {distance !== null && <Box component="span" sx={{ fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 21, whiteSpace: 'nowrap' }}>{fmtDistance(distance)}</Box>}
          </ButtonBase>
        ))}
      </Box>
      {view.mode === 'osm' && meta && (
        <Typography variant="caption" color="text.secondary" component="p" data-testid="stairs-source">
          {t('stairs.sourceOsm', { count: meta.count, date: fmtDate(meta.osmTimestamp ?? meta.lastRefreshed) })}. {t('stairs.dropTip')}
        </Typography>
      )}
      {view.data?.meta.lastError && view.mode === 'tiles' && !view.pending && (
        <Typography variant="caption" color="text.secondary">
          {t('stairs.error', { msg: view.data.meta.lastError.message })}
          {view.data.meta.nextRetryAt && ` ${t('stairs.nextRetry', { time: new Date(view.data.meta.nextRetryAt).toLocaleTimeString(lang === 'en' ? 'en-GB' : 'cs-CZ', { hour: '2-digit', minute: '2-digit' }) })}`}
        </Typography>
      )}
    </Stack>
  );
}

function StairDetail({ stair: s, distance, tileData, onClose }: { stair: Stair; distance: number | null; tileData: boolean; onClose: () => void }) {
  const { t, lang } = useI18n();
  const stepsLabel = useStepsLabel();
  const { plan, locating } = usePlanToStair();
  const bool = (v: boolean | null) => (v === null ? t('stairs.unknown') : v ? t('stairs.yes') : t('stairs.no'));
  const rows: Array<[string, string]> = [
    [t('stairs.attr.steps'), stepsLabel(s) ?? t('stairs.unknown')],
    [t('stairs.attr.drop'), s.drop !== null ? `≈ ${s.drop.toLocaleString()} m` : t('stairs.unknown')],
    [t('stairs.attr.length'), fmtDistance(s.length)],
    [t('stairs.attr.surface'), s.surface ? surfaceLabel(s.surface, lang) : t('stairs.unknown')],
    [t('stairs.attr.width'), s.width !== null ? `${s.width.toLocaleString()} m` : t('stairs.unknown')],
    [t('stairs.attr.handrail'), bool(s.handrail)],
    [t('stairs.attr.lit'), bool(s.lit)],
    [t('stairs.attr.ramp'), bool(s.ramp)],
    [t('stairs.attr.bicycle'), s.bicycle ?? t('stairs.unknown')],
    [t('stairs.attr.top'), s.top ? t('stairs.topKnown') : t('stairs.topUnknown')],
    ...(s.osmIds.length > 1 ? [[t('stairs.attr.flights'), String(s.osmIds.length)] as [string, string]] : []),
  ];
  return (
    <Card variant="outlined" sx={{ borderColor: STAIR_COLOR }} data-testid="stair-detail" aria-label={t('stairs.details')}>
      <Box sx={{ display: 'flex', alignItems: 'center', pl: 1.5 }}>
        <Typography variant="subtitle1" component="h2" sx={{ flex: 1 }}>
          {s.name ?? t('stairs.unnamed')}
          {distance !== null && (
            <Typography component="span" variant="caption" color="text.secondary">
              {' '}
              · {fmtDistance(distance)}
            </Typography>
          )}
        </Typography>
        <IconButton aria-label={t('stairs.close')} onClick={onClose} sx={{ width: 48, height: 48 }}>
          <CloseIcon />
        </IconButton>
      </Box>
      <Box sx={{ px: 1.5, pb: 1 }}>
        <Button fullWidth variant="contained" title={t('stairs.planHereTip')} startIcon={locating ? <CircularProgress size={18} /> : <DirectionsBikeIcon />} onClick={() => plan(s)} disabled={locating} data-testid="stair-plan" sx={{ minHeight: 56, fontFamily: FONT_HEAD, fontWeight: 800, fontSize: 24 }}>
          {t('stairs.planHere')}
        </Button>
        <StartElsewhere key={s.id} onSelect={(from) => plan(s, from)} testid="stair-plan-from" />
        <AddToRoute name={s.name ?? (s.stepCount !== null ? t('stairs.destNameSteps', { count: s.stepCount }) : t('stairs.destName'))} position={stairTarget(s)} />
      </Box>
      <Table size="small">
        <TableBody>
          {rows.map(([k, v]) => (
            <TableRow key={k}>
              <TableCell sx={{ color: 'text.secondary', width: '45%', py: 0.4 }}>{k}</TableCell>
              <TableCell sx={{ py: 0.4 }}>{v}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Box sx={{ px: 1.5, py: 1 }}>
        {s.stepCountPartial && (
          <Typography variant="caption" color="text.secondary" component="div">
            {t('stairs.partialNote')}
          </Typography>
        )}
        {tileData && (
          <Typography variant="caption" color="text.secondary" component="div">
            {t('stairs.tileNote')}
          </Typography>
        )}
        <Stack direction="row" spacing={1} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
          {s.osmIds[0] !== undefined && (
            <Button component={Link} href={`https://www.openstreetmap.org/way/${s.osmIds[0]}`} target="_blank" rel="noopener noreferrer" endIcon={<OpenInNewIcon fontSize="small" />}>
              {t('stairs.openOsm')}
            </Button>
          )}
        </Stack>
      </Box>
    </Card>
  );
}
