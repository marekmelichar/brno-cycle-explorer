import { PLACE_KINDS, type PlaceKind } from '../../services/places';

export const PLACE_PATHS: Record<PlaceKind, string> = {
  home: 'M4 11 12 4l8 7M6 10v10h12V10',
  work: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  wall: 'M5 21 9 3h8l3 18M9 9l4 2M16 7l-3 4 2 5M8 15l5-4',
  other: 'M12 21s7-6.5 7-11.5a7 7 0 1 0-14 0C5 14.5 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5',
};

export function PlaceIcon({ kind, size = 24 }: { kind: PlaceKind; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d={PLACE_PATHS[PLACE_KINDS.includes(kind) ? kind : 'other']} />
    </svg>
  );
}
