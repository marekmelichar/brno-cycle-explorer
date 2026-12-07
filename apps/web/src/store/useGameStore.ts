import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { RiddenMap } from '@bce/geo';

export interface CreditedRide {
  /** Fingerprint of the route (kind + first point + length), so one route is credited once. */
  key: string;
  name: string;
  kind: 'gpx' | 'calculated' | 'manual';
  at: string;
  /** Metres of network ridden for the first time by this route. */
  newMetres: number;
  newFeatures: number;
}

interface GameState {
  /** Game look of the map + discovered/undiscovered colouring of the network. */
  gameMode: boolean;
  /** Imported GPX tracks are credited automatically while game mode is on. */
  autoCreditGpx: boolean;
  ridden: RiddenMap;
  rides: CreditedRide[];
  set: (p: Partial<Omit<GameState, 'set' | 'reset'>>) => void;
  reset: () => void;
}

export const useGameStore = create<GameState>()(
  persist(
    (set) => ({
      gameMode: false,
      autoCreditGpx: true,
      ridden: {},
      rides: [],
      set: (p) => set(p),
      reset: () => set({ ridden: {}, rides: [] }),
    }),
    {
      name: 'bce-game-v1',
      version: 1,
      partialize: (s) => ({ gameMode: s.gameMode, autoCreditGpx: s.autoCreditGpx, ridden: s.ridden, rides: s.rides }),
    },
  ),
);
