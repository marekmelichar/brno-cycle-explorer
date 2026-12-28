import { ButtonBase, useMediaQuery } from '@mui/material';
import LayersIcon from '@mui/icons-material/LayersOutlined';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { FONT, fromTop } from '../../theme';

/** Opens the panel with everything that is not the ride itself: layers, tools, settings. */
/** The desktop side panel is put away; a phone has a sheet instead, which always shows something. */
export function usePanelHidden() {
  const desktop = useMediaQuery('(min-width:900px)');
  return !useAppStore((s) => s.sidebarOpen) && desktop;
}

export function MenuButton() {
  const { t } = useI18n();
  const hidden = usePanelHidden();
  const set = useAppStore((s) => s.set);
  const open = useAppStore((s) => s.tab === 'menu') && !hidden;
  const openMenu = useAppStore((s) => s.openMenu);
  const back = useAppStore((s) => s.back);
  return (
    <ButtonBase
      onClick={() => {
        if (open) return back();
        set({ sidebarOpen: true });
        openMenu();
      }}
      aria-expanded={open}
      title={t('menu.title')}
      data-testid="menu-button"
      sx={{
        position: 'absolute',
        top: fromTop(10),
        right: 10,
        zIndex: 6, // keep basemap settings reachable above the provider error
        height: 44,
        px: 1.5,
        gap: 1,
        fontFamily: FONT,
        fontWeight: 600,
        fontSize: 16,
        borderRadius: '2px',
        bgcolor: open ? 'primary.main' : 'background.paper',
        color: open ? 'primary.contrastText' : 'text.primary',
        boxShadow: '0 0 0 1px var(--bce-edge)',
        '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: 2 },
      }}
    >
      <LayersIcon />
      {t('menu.button')}
    </ButtonBase>
  );
}
