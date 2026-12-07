import { useEffect } from 'react';
import { Box } from '@mui/material';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n';

export const SIDEBAR_DEFAULT = 400;
const SIDEBAR_MIN = 320;
/** Leave the map at least this wide. */
const MAP_MIN = 420;
const SIDEBAR_MAX = 760;

export const clampSidebar = (w: number, viewport = window.innerWidth) =>
  Math.round(Math.max(SIDEBAR_MIN, Math.min(w, SIDEBAR_MAX, viewport - MAP_MIN)));

/**
 * Drag handle on the right edge of the desktop side panel. Drag (mouse, pen or touch) or use the
 * arrow keys; double-click or Home resets the width. The width is remembered.
 */
export function SidebarResizer() {
  const { t } = useI18n();
  const width = useAppStore((s) => s.sidebarWidth);
  const set = useAppStore((s) => s.set);
  const setWidth = (w: number) => set({ sidebarWidth: clampSidebar(w) });

  // a saved width can be too wide for a smaller window
  useEffect(() => {
    const fit = () => {
      const w = useAppStore.getState().sidebarWidth;
      if (clampSidebar(w) !== w) setWidth(w);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startW = width;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const move = (ev: PointerEvent) => setWidth(startW + ev.clientX - startX);
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 80 : 20;
    if (e.key === 'ArrowLeft') setWidth(width - step);
    else if (e.key === 'ArrowRight') setWidth(width + step);
    else if (e.key === 'Home') setWidth(SIDEBAR_DEFAULT);
    else return;
    e.preventDefault();
  };

  return (
    <Box
      role="separator"
      aria-orientation="vertical"
      aria-label={t('app.resizePanel')}
      aria-valuenow={width}
      aria-valuemin={SIDEBAR_MIN}
      aria-valuemax={SIDEBAR_MAX}
      tabIndex={0}
      title={t('app.resizePanelTip')}
      data-testid="sidebar-resizer"
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={() => setWidth(SIDEBAR_DEFAULT)}
      sx={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        right: -4,
        width: 8,
        zIndex: 5,
        cursor: 'col-resize',
        touchAction: 'none',
        outline: 'none',
        '&::after': { content: '""', position: 'absolute', top: 0, bottom: 0, left: 3, width: 2, bgcolor: 'transparent', transition: 'background-color .15s' },
        '&:hover::after, &:focus-visible::after, &:active::after': { bgcolor: 'primary.main' },
      }}
    />
  );
}
