import { useState } from 'react';
import { Box, Button } from '@mui/material';
import type { LngLat } from '@bce/shared';
import { SearchBox } from '../../components/SearchBox';
import { useI18n } from '../../i18n';

/** Next to a "route here" button: the route starts at an address typed in, not at the device location. */
export function StartElsewhere({ onSelect, testid }: { onSelect: (from: { name: string; position: LngLat }) => void; testid: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(!open)} aria-expanded={open} data-testid={testid} sx={{ mt: 1, mr: 1 }}>{t('planner.fromElsewhere')}</Button>
      {open && (
        <Box sx={{ my: 1 }}>
          <SearchBox autoFocus placeholder={t('planner.fromAddress')} onSelect={(r) => onSelect({ name: r.label.split(',').slice(0, 2).join(','), position: [r.lon, r.lat] })} />
        </Box>
      )}
    </>
  );
}
