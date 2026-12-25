import { useEffect, useState } from 'react';
import { ButtonBase, Box, Portal } from '@mui/material';
import { useI18n } from '../../i18n';
import type { Navigation } from '../../hooks/useNavigation';
import { roundMetres } from '../../hooks/useNavigation';
import { fmtKm } from '../../services/format';
import { SAVER_AWAKE_MS, saverSleeps } from '../../services/ride';
import { useAppStore } from '../../store/useAppStore';
import { FONT_HEAD } from '../../theme';
import { TurnIcon } from './TurnIcon';

const HEAD = { fontFamily: FONT_HEAD, fontWeight: 800, lineHeight: 1, whiteSpace: 'nowrap' } as const;

/** The signal drops for a moment between houses; that must not flash the screen. */
const PROBLEM_MS = 5000;

/**
 * Saves the battery between turns: a black screen with the next turn and what is left (black points
 * of an OLED display take no power), and the map under it rests. It lights up before a turn, on any
 * problem and after a touch.
 */
export function RideSaver({ next, left, problem, finished }: { next: Navigation | null; left: number; problem: boolean; finished: boolean }) {
  const { t } = useI18n();
  const on = useAppStore((s) => s.rideSaver);
  const set = useAppStore((s) => s.set);
  const [touched, setTouched] = useState(() => Date.now());
  const [now, setNow] = useState(touched);
  useEffect(() => {
    if (!on) return;
    const touch = (e?: Event) => {
      if ((e?.target as Element | undefined)?.closest?.('[data-testid="ride-dark"]')) return; // that one waits for the whole tap
      setTouched(Date.now());
      setNow(Date.now());
    };
    touch();
    document.addEventListener('pointerdown', touch, true);
    return () => document.removeEventListener('pointerdown', touch, true);
  }, [on]);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setNow(Date.now()), SAVER_AWAKE_MS + 50);
    return () => clearTimeout(timer);
  }, [on, touched]);
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!problem) return setLasting(false);
    const timer = setTimeout(() => setLasting(true), PROBLEM_MS);
    return () => clearTimeout(timer);
  }, [problem]);
  const dark = on && saverSleeps({ idle: Math.max(0, now - touched), turn: next?.distance ?? null, problem: lasting, finished });
  useEffect(() => {
    set({ rideDark: dark });
    return () => set({ rideDark: false });
  }, [dark, set]);
  if (!dark) return null;
  return (
    <Portal>
      <ButtonBase
        disableRipple
        aria-label={t('ride.wake')}
        data-testid="ride-dark"
        // on the click, not on the press: the tap that wakes the screen must not reach what is under it
        onClick={() => setTouched(Date.now())}
        sx={{ position: 'fixed', inset: 0, zIndex: 1400, bgcolor: '#000', color: '#e9ece4', flexDirection: 'column', gap: 3, '& [role="img"]': { bgcolor: 'transparent', color: 'inherit' } }}
      >
        {next && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2.5 }}>
            <TurnIcon turn={next.turn} size={72} label={t(`ride.turn.${next.turn.kind}`, { n: next.turn.exit })} />
            <Box data-testid="ride-dark-turn" sx={{ ...HEAD, fontSize: 64 }}>{next.distance < 975 ? `${roundMetres(next.distance)} m` : fmtKm(next.distance)}</Box>
          </Box>
        )}
        <Box data-testid="ride-dark-left" sx={{ ...HEAD, fontSize: next ? 30 : 72, color: next ? '#a4aca2' : 'inherit' }}>{t('ride.leftShort', { km: fmtKm(left) })}</Box>
      </ButtonBase>
    </Portal>
  );
}
