import type { ReactNode } from 'react';
import { Box, IconButton, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useI18n } from '../i18n';
import { FONT_HEAD } from '../theme';

/** Top of a panel: one step back, what it is, and (phone) the buttons of the sheet. */
export function PanelHeader({ title, status, onBack, testid = 'panel', children }: { title: string; status?: ReactNode; onBack: () => void; testid?: string; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <Box component="header" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minHeight: { xs: 60, md: 76 }, pl: 1, pr: { xs: 0.5, md: 2 }, flexShrink: 0 }}>
      <IconButton onClick={onBack} aria-label={t('app.back')} data-testid={`${testid}-back`} sx={{ width: 48, height: 48, color: 'text.primary' }}>
        <ArrowBackIcon />
      </IconButton>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          component="h1"
          data-testid={`${testid}-title`}
          title={title}
          sx={{ fontFamily: FONT_HEAD, fontWeight: 800, fontSize: { xs: 28, md: 34 }, lineHeight: 1.05, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          {title}
        </Typography>
        {status}
      </Box>
      {children}
    </Box>
  );
}
