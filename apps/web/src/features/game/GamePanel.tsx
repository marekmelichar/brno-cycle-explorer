import { useState, type ReactElement } from 'react';
import { Alert, Box, Button, Checkbox, Divider, FormControlLabel, LinearProgress, Paper, Stack, Switch, Tooltip, Typography } from '@mui/material';
import SportsEsportsIcon from '@mui/icons-material/SportsEsports';
import FlagIcon from '@mui/icons-material/Flag';
import DirectionsBikeIcon from '@mui/icons-material/DirectionsBike';
import RouteIcon from '@mui/icons-material/Route';
import PublicIcon from '@mui/icons-material/Public';
import ExploreIcon from '@mui/icons-material/Explore';
import ParkIcon from '@mui/icons-material/Park';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import MilitaryTechIcon from '@mui/icons-material/MilitaryTech';
import TravelExploreIcon from '@mui/icons-material/TravelExplore';
import { categoryLabel } from '@bce/shared';
import { findQuest, type BadgeId, type Quest } from '@bce/geo';
import { useI18n } from '../../i18n';
import { useInfrastructure } from '../../hooks/data';
import { useCreditActiveRoute, useGameProgress } from '../../hooks/useGame';
import { useGameStore } from '../../store/useGameStore';
import { useAppStore } from '../../store/useAppStore';
import { LineSwatch } from '../../components/LineSwatch';
import { fmtDateTime, fmtDistance, fmtInt, fmtKm, fmtPct } from '../../services/format';
import { mapCenter } from '../../services/mapHandle';
import { BRNO_CENTER } from '../../services/geometry';
import type { LngLat } from '@bce/shared';

const BADGE_ICONS: Record<BadgeId, ReactElement> = {
  first_path: <FlagIcon />,
  km_5: <DirectionsBikeIcon />,
  km_25: <RouteIcon />,
  km_100: <MilitaryTechIcon />,
  all_types: <ExploreIcon />,
  paths_25: <ParkIcon />,
  contraflow_10: <SwapHorizIcon />,
  network_10: <PublicIcon />,
  network_50: <EmojiEventsIcon />,
};

const GOLD = '#f2c14e';

export function GamePanel() {
  const { t, lang } = useI18n();
  const gameMode = useGameStore((s) => s.gameMode);
  const autoCredit = useGameStore((s) => s.autoCreditGpx);
  const rides = useGameStore((s) => s.rides);
  const setGame = useGameStore((s) => s.set);
  const resetGame = useGameStore((s) => s.reset);
  const ridden = useGameStore((s) => s.ridden);
  const active = useAppStore((s) => s.activeRoute);
  const { data, isLoading } = useInfrastructure();
  const p = useGameProgress();
  const { credit, canCredit, credited } = useCreditActiveRoute();
  const [quest, setQuest] = useState<Quest | null | undefined>(undefined);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);

  const showQuest = (q: Quest) => {
    const s = useAppStore.getState();
    s.fitTo(q.bbox);
    s.set({ selectedFeatureId: q.featureId, sheet: 'peek' });
  };
  const nextQuest = (skip: number[]) => {
    if (!data) return;
    const near = (mapCenter() ?? BRNO_CENTER) as LngLat;
    setQuest(findQuest(data.data.features, ridden, near, skip));
  };

  const levelShare = p && p.nextLevelXp > p.levelXp ? (p.xp - p.levelXp) / (p.nextLevelXp - p.levelXp) : 0;

  return (
    <Stack spacing={1.5} sx={{ p: 2 }} data-testid="game-panel">
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
        <FormControlLabel
          sx={{ flex: 1, alignItems: 'flex-start', m: 0 }}
          control={<Switch checked={gameMode} onChange={(e) => setGame({ gameMode: e.target.checked })} inputProps={{ 'aria-label': t('game.toggle') }} data-testid="game-mode-toggle" />}
          label={
            <Box sx={{ pt: 0.75 }}>
              <Typography variant="subtitle2">{t('game.toggle')}</Typography>
              <Typography variant="caption" color="text.secondary">
                {t('game.toggleHelp')}
              </Typography>
            </Box>
          }
        />
      </Box>

      {isLoading && <LinearProgress />}
      {!isLoading && !p && <Alert severity="warning">{t('game.noData')}</Alert>}

      {p && (
        <>
          <Paper
            variant="outlined"
            data-testid="game-level-card"
            sx={{ p: 1.5, bgcolor: '#3b2a17', color: '#fff4d6', borderColor: '#a8875a', borderWidth: 2 }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <SportsEsportsIcon sx={{ color: GOLD }} />
              <Typography variant="h6" sx={{ color: GOLD, flex: 1, fontWeight: 800 }} data-testid="game-level">
                {t('game.level', { level: p.level })}
              </Typography>
              <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }} data-testid="game-xp">
                {fmtInt(p.xp)} XP
              </Typography>
            </Box>
            <LinearProgress
              variant="determinate"
              value={Math.round(levelShare * 100)}
              sx={{ height: 8, borderRadius: 4, my: 1, bgcolor: 'rgba(255,244,214,0.2)', '& .MuiLinearProgress-bar': { bgcolor: GOLD } }}
              aria-label={t('game.nextLevel', { xp: fmtInt(p.nextLevelXp - p.xp) })}
            />
            <Typography variant="caption" sx={{ display: 'block', opacity: 0.9 }}>
              {t('game.nextLevel', { xp: fmtInt(p.nextLevelXp - p.xp) })}
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.75 }} data-testid="game-coverage">
              {t('game.coverage', { ridden: fmtKm(p.riddenLength), total: fmtKm(p.totalLength), share: fmtPct(p.share) })}
            </Typography>
            <Typography variant="caption" sx={{ opacity: 0.85 }}>
              {t('game.discoveredCount', { n: fmtInt(p.discovered), total: fmtInt(p.features) })}
            </Typography>
          </Paper>

          <Box>
            <Typography variant="subtitle2" gutterBottom>
              {t('game.creditTitle')}
            </Typography>
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1 }}>
              {active ? t('game.creditActive', { name: active.name }) : t('game.creditNone')}
            </Typography>
            <Button
              variant="contained"
              size="small"
              startIcon={<DirectionsBikeIcon />}
              disabled={!canCredit || credited}
              onClick={() => credit()}
              data-testid="game-credit-route"
            >
              {credited ? t('game.creditDone') : t('game.credit')}
            </Button>
            <FormControlLabel
              sx={{ display: 'flex', mt: 0.5 }}
              control={<Checkbox size="small" checked={autoCredit} onChange={(e) => setGame({ autoCreditGpx: e.target.checked })} />}
              label={<Typography variant="caption">{t('game.autoCredit')}</Typography>}
            />
          </Box>

          <Divider />
          <Box data-testid="game-quest">
            <Typography variant="subtitle2" gutterBottom>
              {t('game.questTitle')}
            </Typography>
            {quest === undefined && (
              <Button size="small" variant="outlined" startIcon={<TravelExploreIcon />} onClick={() => nextQuest(skipped)} data-testid="game-quest-find">
                {t('game.questFind')}
              </Button>
            )}
            {quest === null && <Typography variant="body2" color="text.secondary">{t('game.questNone')}</Typography>}
            {quest && (
              <Paper variant="outlined" sx={{ p: 1.25 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <LineSwatch category={quest.category} />
                  <Typography variant="body2" sx={{ flex: 1 }}>
                    {categoryLabel(quest.category, lang)}
                  </Typography>
                </Box>
                <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }} data-testid="game-quest-info">
                  {t('game.questInfo', { length: fmtDistance(quest.length), distance: fmtDistance(quest.distance), xp: fmtInt(Math.round(quest.length * 0.1 + 25)) })}
                </Typography>
                <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                  <Button size="small" variant="contained" onClick={() => showQuest(quest)} data-testid="game-quest-show">
                    {t('game.questShow')}
                  </Button>
                  <Button
                    size="small"
                    onClick={() => {
                      const skip = [...skipped, quest.featureId];
                      setSkipped(skip);
                      nextQuest(skip);
                    }}
                  >
                    {t('game.questOther')}
                  </Button>
                </Stack>
              </Paper>
            )}
          </Box>

          <Divider />
          <Box>
            <Typography variant="subtitle2" gutterBottom>
              {t('game.byCategory')}
            </Typography>
            <Stack spacing={0.75} data-testid="game-categories">
              {p.byCategory.map((c) => (
                <Box key={c.category}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                    <LineSwatch category={c.category} />
                    <Typography variant="body2" sx={{ flex: 1, lineHeight: 1.2 }}>
                      {categoryLabel(c.category, lang)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {fmtPct(c.total ? c.ridden / c.total : 0)} · {c.discovered}/{c.features}
                    </Typography>
                  </Box>
                  <LinearProgress variant="determinate" value={c.total ? Math.min(100, (100 * c.ridden) / c.total) : 0} sx={{ height: 4, borderRadius: 2, mt: 0.25 }} />
                </Box>
              ))}
            </Stack>
          </Box>

          <Divider />
          <Box>
            <Typography variant="subtitle2" gutterBottom>
              {t('game.badgesTitle', { n: p.badges.filter((b) => b.earned).length, total: p.badges.length })}
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1 }} data-testid="game-badges">
              {p.badges.map((b) => (
                <Tooltip key={b.id} title={`${t(`game.badges.${b.id}.desc`)} (${fmtPct(b.progress)})`}>
                  <Paper
                    variant="outlined"
                    data-testid={`game-badge-${b.id}`}
                    data-earned={b.earned ? 'true' : 'false'}
                    sx={{
                      p: 1,
                      textAlign: 'center',
                      opacity: b.earned ? 1 : 0.55,
                      borderColor: b.earned ? GOLD : 'divider',
                      bgcolor: b.earned ? 'rgba(242,193,78,0.12)' : undefined,
                      '& svg': { color: b.earned ? GOLD : 'text.disabled' },
                    }}
                  >
                    {BADGE_ICONS[b.id]}
                    <Typography variant="caption" component="div" sx={{ lineHeight: 1.15, mt: 0.25 }}>
                      {t(`game.badges.${b.id}.name`)}
                    </Typography>
                    {!b.earned && <LinearProgress variant="determinate" value={Math.round(b.progress * 100)} sx={{ height: 3, borderRadius: 2, mt: 0.5 }} />}
                  </Paper>
                </Tooltip>
              ))}
            </Box>
          </Box>

          {rides.length > 0 && (
            <>
              <Divider />
              <Box>
                <Typography variant="subtitle2" gutterBottom>
                  {t('game.ridesTitle')}
                </Typography>
                <Stack spacing={0.5} data-testid="game-rides">
                  {rides.slice(0, 8).map((r) => (
                    <Box key={r.key} sx={{ display: 'flex', gap: 1, fontSize: 12.5 }}>
                      <Box sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</Box>
                      <Box sx={{ color: r.newMetres > 0 ? 'success.main' : 'text.secondary', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                        +{fmtKm(r.newMetres)}
                      </Box>
                      <Box sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{fmtDateTime(r.at)}</Box>
                    </Box>
                  ))}
                </Stack>
              </Box>
            </>
          )}

          <Alert severity="info" variant="outlined" sx={{ '& .MuiAlert-message': { fontSize: 12 } }}>
            {t('game.rules')}
          </Alert>

          {confirmReset ? (
            <Alert
              severity="warning"
              action={
                <Stack direction="row">
                  <Button color="inherit" size="small" onClick={() => setConfirmReset(false)}>
                    {t('game.resetCancel')}
                  </Button>
                  <Button
                    color="inherit"
                    size="small"
                    data-testid="game-reset-confirm"
                    onClick={() => {
                      resetGame();
                      setConfirmReset(false);
                      setQuest(undefined);
                      setSkipped([]);
                    }}
                  >
                    {t('game.resetConfirm')}
                  </Button>
                </Stack>
              }
            >
              {t('game.resetQuestion')}
            </Alert>
          ) : (
            <Button size="small" color="inherit" onClick={() => setConfirmReset(true)} disabled={!rides.length} data-testid="game-reset">
              {t('game.reset')}
            </Button>
          )}
        </>
      )}
    </Stack>
  );
}
