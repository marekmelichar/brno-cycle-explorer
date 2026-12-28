import { ButtonBase } from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n';

/** Handle on the left edge of the map: hides the desktop side panel and brings it back. */
export function SidebarToggle() {
  const { t } = useI18n();
  const open = useAppStore((s) => s.sidebarOpen);
  const set = useAppStore((s) => s.set);
  const label = t(open ? 'app.hideSidebar' : 'app.showSidebar');
  return (
    <ButtonBase
      onClick={() => set({ sidebarOpen: !open })}
      aria-label={label}
      aria-expanded={open}
      aria-controls="sidebar"
      title={label}
      data-testid="sidebar-toggle"
      sx={{
        position: 'absolute',
        left: 0,
        top: '50%',
        zIndex: 3,
        width: 24,
        height: 64,
        mt: '-32px',
        borderRadius: '0 2px 2px 0',
        bgcolor: 'background.paper',
        color: 'text.primary',
        boxShadow: '0 0 0 1px var(--bce-edge)',
        // solid: a see-through tint would show the map under it
        '&:hover': { bgcolor: 'primary.main', color: 'primary.contrastText' },
        '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: 2 },
      }}
    >
      {open ? <ChevronLeftIcon /> : <ChevronRightIcon />}
    </ButtonBase>
  );
}
