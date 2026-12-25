import type { ReactNode } from 'react';
import { FormControlLabel, Switch } from '@mui/material';

/** Label on the left, switch on the right; the whole row is the target. */
export function SwitchRow({ label, checked, onChange, testid }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; testid?: string }) {
  return (
    <FormControlLabel
      labelPlacement="start"
      control={<Switch checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testid} />}
      label={label}
      sx={{ display: 'flex', justifyContent: 'space-between', minHeight: 48, mx: 0, gap: 1 }}
    />
  );
}
