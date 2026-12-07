import { Box, ButtonBase, LinearProgress, Paper, Typography } from '@mui/material';
import SportsEsportsIcon from '@mui/icons-material/SportsEsports';
import { useI18n } from '../../i18n';
import { useGameProgress } from '../../hooks/useGame';
import { useAppStore } from '../../store/useAppStore';
import { fmtInt, fmtPct } from '../../services/format';

/** Map overlay in game mode: level, XP towards the next level and share of the network discovered. */
export function GameHud() {
  const { t } = useI18n();
  const p = useGameProgress();
  if (!p) return null;
  const levelShare = p.nextLevelXp > p.levelXp ? (p.xp - p.levelXp) / (p.nextLevelXp - p.levelXp) : 0;
  return (
    <Paper elevation={4} sx={{ borderRadius: 2, overflow: 'hidden', bgcolor: '#3b2a17', color: '#fff4d6', border: '2px solid #a8875a' }}>
      <ButtonBase
        data-testid="game-hud"
        onClick={() => useAppStore.getState().set({ tab: 'game', sheet: 'half' })}
        aria-label={t('game.hudAria', { level: p.level, share: fmtPct(p.share) })}
        sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.25, py: 0.75, width: '100%', textAlign: 'left' }}
      >
        <SportsEsportsIcon sx={{ color: '#f2c14e' }} fontSize="small" />
        <Box sx={{ flex: 1, minWidth: 140 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: '#f2c14e' }} data-testid="game-hud-level">
              {t('game.level', { level: p.level })}
            </Typography>
            <Typography variant="caption" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {t('game.hudShare', { share: fmtPct(p.share) })}
            </Typography>
          </Box>
          <LinearProgress
            variant="determinate"
            value={Math.round(levelShare * 100)}
            sx={{ height: 6, borderRadius: 3, my: 0.25, bgcolor: 'rgba(255,244,214,0.2)', '& .MuiLinearProgress-bar': { bgcolor: '#f2c14e' } }}
          />
          <Typography variant="caption" sx={{ fontSize: 10.5, opacity: 0.85, fontVariantNumeric: 'tabular-nums' }}>
            {t('game.xpLine', { xp: fmtInt(p.xp), next: fmtInt(p.nextLevelXp) })}
          </Typography>
        </Box>
      </ButtonBase>
    </Paper>
  );
}
