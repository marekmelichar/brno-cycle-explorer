import { PLACE_KINDS, type PlaceKind } from '../../services/places';

export const PLACE_PATHS: Record<PlaceKind, string> = {
  home: 'M4 11 12 4l8 7M6 10v10h12V10',
  work: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  other: 'm12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
};

export function PlaceIcon({ kind, size = 24 }: { kind: PlaceKind; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d={PLACE_PATHS[PLACE_KINDS.includes(kind) ? kind : 'other']} />
    </svg>
  );
}
