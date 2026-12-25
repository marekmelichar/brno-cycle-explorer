import { useEffect, useMemo, type ReactNode } from 'react';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { createAppTheme, SHEET } from '../theme';
import { useAppStore } from '../store/useAppStore';

/** Day / night sheet for the whole interface (the map follows in MapView). */
export function AppTheme({ children }: { children: ReactNode }) {
  const night = useAppStore((s) => s.night);
  const theme = useMemo(() => createAppTheme(night), [night]);
  useEffect(() => {
    document.documentElement.style.colorScheme = night ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', SHEET[night ? 'night' : 'day'].paper);
  }, [night]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
