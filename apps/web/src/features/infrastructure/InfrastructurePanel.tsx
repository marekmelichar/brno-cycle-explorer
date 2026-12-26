import { useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  IconButton,
  LinearProgress,
  Slider,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { CATEGORY_ORDER, categoryDescription, categoryLabel, unmatchedLabel, type InfraCategory } from '@bce/shared';
import { useI18n } from '../../i18n';
import { apiErrorText } from '../../services/api';
import { useAppConfig, useDatasetStats, useImportInfrastructure, useInfrastructure, useRefreshInfrastructure } from '../../hooks/data';
import { routeColorModeOf, useAppStore } from '../../store/useAppStore';
import { fmtDate, fmtDateTime, fmtInt, fmtKm } from '../../services/format';
import { SwitchRow } from '../../components/SwitchRow';
import { LineSwatch } from '../../components/LineSwatch';
import { notifyPromise, useNotify } from '../../components/Notifier';

export function DataStatus() {
  const { data, isLoading, error, refetch } = useInfrastructure();
  const refresh = useRefreshInfrastructure();
  const imp = useImportInfrastructure();
  const canImport = !!useAppConfig().data?.dataImport;
  const notify = useNotify();
  const { t, lang } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const meta = data?.meta;
  const lastErrorText = meta?.lastError ? (lang === 'en' && meta.lastError.code ? t(`apiErrors.${meta.lastError.code}`) : meta.lastError.message) : '';

  const onImport = async (f: File) => {
    try {
      const json = JSON.parse(await f.text());
      await imp.mutateAsync(json);
      notify(t('infra.imported'), 'success');
    } catch (e) {
      notify(t('infra.importFailed', { msg: apiErrorText(e, t) }), 'error');
    }
  };

  return (
    <Box data-testid="data-status">
      {(isLoading || meta?.refreshing || refresh.isPending) && <LinearProgress sx={{ mb: 1 }} />}
      {error && (
        <Alert severity="error" action={<Button color="inherit" onClick={() => refetch()}>{t('infra.retry')}</Button>} sx={{ mb: 1 }}>
          {apiErrorText(error, t)}
        </Alert>
      )}
      {meta && meta.featureCount === 0 && !meta.refreshing && (
        <Alert severity="warning" sx={{ mb: 1 }}>
          {t('infra.noData', { reason: meta.lastError ? `: ${lastErrorText}` : '.' })}
        </Alert>
      )}
      {meta && meta.featureCount > 0 && meta.lastError && (
        <Alert severity="warning" sx={{ mb: 1 }}>
          {t('infra.lastFailed', { msg: lastErrorText, when: fmtDateTime(meta.lastRefreshed) })}
        </Alert>
      )}
      {meta && (
        <Box sx={{ fontSize: 14, color: 'text.secondary', display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.5, rowGap: 0.25 }}>
          <span>{t('infra.source')}</span>
          <Box component="span" sx={{ color: 'text.primary' }}>
            {meta.source === 'official' ? t('infra.srcOfficial') : meta.source === 'imported' ? t('infra.srcImported') : '—'}
          </Box>
          <span>{t('infra.features')}</span>
          <Box component="span" sx={{ color: 'text.primary' }} data-testid="feature-count">
            {fmtInt(meta.featureCount)}
            {meta.expectedCount !== null && meta.expectedCount !== meta.featureCount ? t('infra.of', { n: fmtInt(meta.expectedCount) }) : ''}
          </Box>
          <span>{t('infra.updated')}</span>
          <Box component="span" sx={{ color: 'text.primary' }} data-testid="last-refreshed">
            {fmtDateTime(meta.lastRefreshed)}
          </Box>
          <span>{t('infra.cityExport')}</span>
          <Box component="span" sx={{ color: 'text.primary' }}>
            {fmtDate(meta.latestExportDate)}
          </Box>
        </Box>
      )}
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
        <Button
          variant="outlined"
          startIcon={refresh.isPending ? <CircularProgress size={14} /> : <RefreshIcon />}
          disabled={refresh.isPending}
          onClick={() =>
            notifyPromise(refresh.mutateAsync(), {
                  loading: t('data.loading'),
                  success: (d) => t('data.refreshed', { count: d.meta.featureCount }),
                  error: (e) => t('data.refreshFailed', { msg: apiErrorText(e, t) }),
                }).catch(() => undefined)
          }
        >
          {t('infra.refresh')}
        </Button>
        {canImport && (
          <>
            <Tooltip title={t('infra.importTip')}>
              <Button variant="text" startIcon={<UploadFileIcon />} data-testid="infra-import" onClick={() => fileRef.current?.click()} disabled={imp.isPending}>
                {t('infra.import')}
              </Button>
            </Tooltip>
            <input
              ref={fileRef}
              type="file"
              accept=".geojson,.json,application/geo+json,application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImport(f);
                e.target.value = '';
              }}
            />
          </>
        )}
      </Stack>
    </Box>
  );
}

/** Types of the city's cycling infrastructure one by one, with their lengths and explanations. */
export function CityLayers() {
  const { t, lang } = useI18n();
  const routeColorMode = useAppStore(routeColorModeOf);
  const visible = useAppStore((s) => s.visibleCategories);
  const toggle = useAppStore((s) => s.toggleCategory);
  const setAll = useAppStore((s) => s.setAllCategories);
  const showInfra = useAppStore((s) => s.showInfra);
  const opacity = useAppStore((s) => s.infraOpacity);
  const set = useAppStore((s) => s.set);
  const stats = useDatasetStats();
  const [explained, setExplained] = useState<InfraCategory | null>(null);
  const byCat = new Map(stats?.byCategory.map((c) => [c.category, c]));

  return (
    <Box>
      <SwitchRow label={<Typography variant="subtitle1" component="span">{t('infra.layers')}</Typography>} checked={showInfra} onChange={(v) => set({ showInfra: v })} testid="infra-switch" />
      <Box data-testid="category-toggles" sx={{ opacity: showInfra ? 1 : 0.5 }}>
        {CATEGORY_ORDER.map((c) => {
          const st = byCat.get(c);
          return (
            <Box key={c} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center' }}>
              <FormControlLabel
                disabled={!showInfra}
                control={<Checkbox checked={visible[c]} onChange={() => toggle(c)} inputProps={{ 'aria-label': categoryLabel(c, lang) }} data-testid={`toggle-${c}`} sx={{ p: 1 }} />}
                label={
                  <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 1, lineHeight: 1.2 }}>
                    <LineSwatch category={c} />
                    <span>
                      {categoryLabel(c, lang)}
                      <Typography variant="caption" color="text.secondary" component="span" sx={{ display: 'block' }}>{st ? fmtKm(st.geodesicLength) : '–'}</Typography>
                    </span>
                  </Box>
                }
                sx={{ flex: 1, minWidth: 0, minHeight: 48, mr: 0, ml: -1 }}
              />
              <IconButton aria-label={t('infra.explain', { label: categoryLabel(c, lang) })} aria-expanded={explained === c} onClick={() => setExplained(explained === c ? null : c)} sx={{ width: 44, height: 44, color: 'text.primary' }}>
                <InfoOutlinedIcon fontSize="small" />
              </IconButton>
              {explained === c && <Typography variant="body2" color="text.secondary" data-testid="category-explanation" sx={{ width: '100%', pl: 4, pb: 1 }}>{categoryDescription(c, lang)}</Typography>}
            </Box>
          );
        })}
      </Box>
      <Box sx={{ display: 'flex' }}>
        <Button onClick={() => setAll(true)}>{t('infra.all')}</Button>
        <Button onClick={() => setAll(false)}>{t('infra.none')}</Button>
      </Box>
      <Typography variant="body2" id="opacity-label">{t('infra.opacity', { v: Math.round(opacity * 100) })}</Typography>
      <Box sx={{ px: 1 }}>
        <Slider value={opacity} min={0.15} max={1} step={0.05} onChange={(_, v) => set({ infraOpacity: v as number })} aria-labelledby="opacity-label" />
      </Box>
      <Box data-testid="route-colour-note" sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
        <svg width={28} height={10} aria-hidden="true" style={{ flexShrink: 0, marginTop: 5 }}>
          <line x1={1} y1={5} x2={27} y2={5} stroke="#0b1220" strokeWidth={7} />
          <line x1={1} y1={5} x2={27} y2={5} stroke="#f1f5f9" strokeWidth={4} strokeDasharray="5 4" />
        </svg>
        <Typography variant="caption" color="text.secondary">
          {routeColorMode === 'cars' ? t('infra.routeNoteCars') : routeColorMode === 'simple' ? t('infra.routeNoteSimple') : routeColorMode === 'slope' ? t('infra.routeNoteSlope') : routeColorMode === 'noise' ? t('infra.routeNoteNoise') : t('infra.routeNote', { unmatched: unmatchedLabel(lang) })}
        </Typography>
      </Box>
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>{t('infra.lengthsNote')}</Typography>
    </Box>
  );
}
