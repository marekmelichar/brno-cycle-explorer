export const surfaces = ['asphalt', 'earth', 'wood', 'concrete'] as const;
export type Surface = (typeof surfaces)[number];

export interface UrbanSpot {
  name: string;
  position: [number, number]; // longitude, latitude
  type: 'pumptrack' | 'dirt' | 'skatepark' | 'bike_area';
  surface: Surface;
  difficulty: string | null;
  approximate: boolean;
  source: string;
  photo?: string;
}

// Editorial estimates for dry conditions, 2026-12-28. Never infer ride access from a pin.
// Bystrc positions: © OpenStreetMap contributors, ways 1028934105 and 73493063.
export const urbanSpots: UrbanSpot[] = [
  {
    name: 'Vinohrady', position: [16.663571, 49.202789], type: 'pumptrack',
    surface: 'asphalt', difficulty: '1–3', approximate: false,
    source: 'https://www.mtbczech.cz/pumptrack/Pumptrack-Vinohrady',
  },
  {
    name: 'Lesná', position: [16.627121, 49.226329], type: 'pumptrack',
    surface: 'asphalt', difficulty: '1–2', approximate: false,
    source: 'https://www.mtbczech.cz/pumptrack/Pumptrack-Brno-Lesna',
  },
  {
    name: 'Bystrc – Pod Pekárnou', position: [16.51615, 49.21475], type: 'pumptrack',
    surface: 'asphalt', difficulty: '1–3', approximate: false,
    source: 'https://paro.damenavas.cz/project/835/?id=835',
  },
  {
    name: 'Obřany', position: [16.63933, 49.22722], type: 'pumptrack',
    surface: 'wood', difficulty: '1–2', approximate: false,
    source: 'https://www.mtbczech.cz/pumptrack/Pupmtrack-Obrany',
  },
  {
    name: 'Komárov', position: [16.623264, 49.167663], type: 'pumptrack',
    surface: 'earth', difficulty: '2', approximate: false,
    source: 'https://www.mtbczech.cz/pumptrack/Pumptrack-Brno-Komarov',
  },
  {
    name: 'Líšeň – Rokle', position: [16.682413, 49.209791], type: 'pumptrack',
    surface: 'earth', difficulty: '2–3', approximate: false,
    source: 'https://www.mtbczech.cz/pumptrack/Pumptrack-Rokle',
  },
  {
    name: 'Bystrc – Dirtpark', position: [16.51696, 49.21467], type: 'dirt',
    surface: 'earth', difficulty: '4–5', approximate: false,
    source: 'https://www.tbb-bike.cz/pumptrack-pod-pekarnou-brno-oteviracka/',
  },
  {
    name: 'Černovice', position: [16.63796, 49.17937], type: 'pumptrack',
    surface: 'earth', difficulty: null, approximate: true,
    source: 'https://www.brno-cernovice.cz/aktuality/slavnostni-otevreni-noveho-pumptracku-v-brne-cernovicich',
  },
  {
    name: 'Bohunice – skatepark', position: [16.569095, 49.167537], type: 'skatepark',
    surface: 'concrete', difficulty: '2–4', approximate: false,
    source: 'https://sportera.cz/place/skatepark/ska-skatepark-bohunice',
  },
  {
    name: 'Lužánky – inline park', position: [16.612648, 49.205192], type: 'skatepark',
    surface: 'concrete', difficulty: null, approximate: false,
    source: 'https://sportera.cz/place/skatepark/ska-inline-park-luzanky',
  },
];

export function filterSpots(surface: Surface | 'all') {
  return urbanSpots.filter((spot) => surface === 'all' || surface === spot.surface);
}
