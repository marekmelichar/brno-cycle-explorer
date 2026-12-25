import { Box, type SvgIconProps } from '@mui/material';
import KeepLeft from '@mui/icons-material/ForkLeft';
import KeepRight from '@mui/icons-material/ForkRight';
import Roundabout from '@mui/icons-material/RoundaboutRight';
import Left from '@mui/icons-material/TurnLeft';
import Right from '@mui/icons-material/TurnRight';
import SharpLeft from '@mui/icons-material/TurnSharpLeft';
import SharpRight from '@mui/icons-material/TurnSharpRight';
import SlightLeft from '@mui/icons-material/TurnSlightLeft';
import SlightRight from '@mui/icons-material/TurnSlightRight';
import UTurn from '@mui/icons-material/UTurnLeft';
import type { ComponentType } from 'react';
import type { RouteTurn, TurnKind } from '@bce/shared';

const ICON: Record<TurnKind, ComponentType<SvgIconProps>> = {
  left: Left, slight_left: SlightLeft, sharp_left: SharpLeft, keep_left: KeepLeft,
  right: Right, slight_right: SlightRight, sharp_right: SharpRight, keep_right: KeepRight,
  uturn: UTurn, roundabout: Roundabout,
};

export function TurnIcon({ turn, size, label }: { turn: RouteTurn; size: number; label: string }) {
  const Icon = ICON[turn.kind];
  return (
    <Box role="img" aria-label={label} sx={{ position: 'relative', width: size, height: size, mx: 'auto', flexShrink: 0, bgcolor: 'primary.main', color: 'primary.contrastText', borderRadius: '2px' }}>
      <Icon sx={{ fontSize: size, display: 'block' }} />
      {turn.exit && <Box component="span" sx={{ position: 'absolute', right: 4, bottom: 0, fontWeight: 800, fontSize: size * 0.32, lineHeight: 1.1 }}>{turn.exit}</Box>}
    </Box>
  );
}
