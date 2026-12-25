import type { ReactNode } from 'react';
import { Box, ButtonBase, Collapse, Typography } from '@mui/material';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';

/** Part of a panel folded behind its heading, across the full width of the panel. */
export function Fold({ id, title, open, onToggle, testid, quiet, children }: { id: string; title: string; open: boolean; onToggle: () => void; testid: string; quiet?: boolean; children: ReactNode }) {
  return (
    <Box sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
      <ButtonBase
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={id}
        data-testid={testid}
        sx={{ display: 'flex', width: '100%', minHeight: 52, px: 2, gap: 1, justifyContent: 'space-between', textAlign: 'left', '&:hover': { bgcolor: 'action.hover' }, '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'secondary.main', outlineOffset: -3 } }}
      >
        <Typography variant={quiet ? 'body1' : 'subtitle1'} component="span" sx={quiet ? { fontWeight: 600 } : undefined}>{title}</Typography>
        {open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
      </ButtonBase>
      <Collapse in={open} id={id} unmountOnExit>{children}</Collapse>
    </Box>
  );
}
