import { createSvgIcon } from '@mui/material';

/** The outlined cloud of the other weather signs, moved up to leave room for what falls from it. */
const cloud = (
  <path
    transform="translate(1.4 -2.6) scale(0.88)"
    d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM19 18H6c-2.21 0-4-1.79-4-4s1.79-4 4-4h.71C7.37 7.69 9.48 6 12 6c3.04 0 5.5 2.46 5.5 5.5v.5H19c1.66 0 3 1.34 3 3s-1.34 3-3 3z"
  />
);
const line = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' } as const;

export const RainIcon = createSvgIcon(
  <>
    {cloud}
    <path {...line} strokeWidth="2" d="M7.6 18 6.2 22M12.6 18l-1.4 4M17.6 18l-1.4 4" />
  </>,
  'Rain',
);

/** Rain with snow. */
export const SleetIcon = createSvgIcon(
  <>
    {cloud}
    <path {...line} strokeWidth="2" d="M7.6 18 6.2 22" />
    <path {...line} strokeWidth="1.4" d="M15 17v6M12.4 18.5l5.2 3M17.6 18.5l-5.2 3" />
  </>,
  'Sleet',
);
