import { createTheme, type Theme } from '@mui/material/styles';

/**
 * "Topo" look: a printed map sheet. Ink on white paper, square corners and ink outlines instead of
 * shadows; at night a slate sheet. Red is reserved for the planned route and the main action, so
 * the MUI primary colour (selection, tabs, switches) is ink.
 */
export const SHEET = {
  day: { paper: '#fbfbf8', page: '#f1f2ec', ink: '#17201c', soft: '#56605a', line: '#d9dbd3', tint: '#e3ecd6', red: '#d3122d', redHover: '#ae0c23', onRed: '#ffffff' },
  night: { paper: '#1b1f1e', page: '#141716', ink: '#f1f3ec', soft: '#b0b8b1', line: '#363c39', tint: '#2c3a31', red: '#dc2f3a', redHover: '#ee4550', onRed: '#ffffff' },
} as const;

export const FONT = '"Sofia Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
/** Distance from the top edge, clear of the camera cut-out in the full screen. */
export const fromTop = (px: number) => `calc(${px}px + env(safe-area-inset-top, 0px))`;
export const FONT_HEAD = '"Sofia Sans Extra Condensed", "Sofia Sans", "Arial Narrow", sans-serif';

export function createAppTheme(night: boolean): Theme {
  const c = SHEET[night ? 'night' : 'day'];
  const head = { fontFamily: FONT_HEAD, fontWeight: 700, lineHeight: 1.15 };
  return createTheme({
    palette: {
      mode: night ? 'dark' : 'light',
      primary: { main: c.ink, contrastText: c.paper },
      secondary: { main: c.red, contrastText: c.onRed },
      background: { default: c.page, paper: c.paper },
      divider: c.line,
      text: { primary: c.ink, secondary: c.soft },
    },
    shape: { borderRadius: 2 },
    typography: {
      fontFamily: FONT,
      fontSize: 14,
      h5: { ...head, fontSize: 28 },
      h6: { ...head, fontSize: 24 },
      subtitle1: { ...head, fontSize: 21 },
      subtitle2: { ...head, fontSize: 19 },
      body2: { fontSize: 15 },
      caption: { fontSize: 14, lineHeight: 1.4 },
      button: { textTransform: 'none', fontWeight: 600 },
      overline: { ...head, textTransform: 'none', letterSpacing: 0, fontSize: 17 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          ':root': { '--bce-paper': c.paper, '--bce-edge': night ? '#0f1211' : '#c3c7bd', '--bce-fill': night ? '#272c2a' : '#eff0ea', '--bce-ink': c.ink, '--bce-soft': c.soft, '--bce-red': c.red, '--bce-on-red': c.onRed, '--bce-tint': c.tint, '--bce-rain': night ? '#8cc6de' : '#1f5f80', '--bce-icon-filter': night ? 'invert(1)' : 'none' },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: 'none' },
          // floating sheets are outlined like the map frame instead of casting a shadow
          elevation: ({ ownerState }) => (ownerState.elevation ? { boxShadow: 'none', border: `1px solid ${night ? '#0f1211' : '#c3c7bd'}` } : {}),
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { minHeight: 44 },
          containedPrimary: { backgroundColor: c.red, color: c.onRed, '&:hover': { backgroundColor: c.redHover } },
        },
      },
      // the default thumb is white: lost on the day paper when off
      MuiSwitch: { styleOverrides: { switchBase: { color: c.soft } } },
      MuiToggleButton: { styleOverrides: { root: { minHeight: 44, fontSize: 15, color: c.ink, '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: c.ink, color: c.paper } } } },
      MuiTooltip: { styleOverrides: { tooltip: { fontSize: 13, backgroundColor: c.ink, color: c.paper } } },
      MuiTableCell: { styleOverrides: { root: { borderColor: c.line, fontSize: 15 } } },
    },
  });
}
