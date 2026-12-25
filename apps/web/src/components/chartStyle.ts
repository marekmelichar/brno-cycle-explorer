import { useTheme } from '@mui/material';

/** Recharts takes plain values, not theme tokens: axis, grid and tooltip colours of the current sheet. */
export function useChartStyle() {
  const { palette } = useTheme();
  const text = { color: palette.text.primary };
  return {
    dark: palette.mode === 'dark',
    axis: palette.text.secondary,
    line: palette.divider,
    paper: palette.background.paper,
    tooltip: {
      cursor: { fill: palette.action.hover },
      contentStyle: { background: palette.background.paper, border: `1.5px solid ${palette.text.primary}`, fontSize: 13 },
      labelStyle: text,
      itemStyle: text,
    },
  };
}
