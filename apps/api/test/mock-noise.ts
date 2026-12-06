/** Esri JSON like the city noise layer: 70 dB square around Brno centre, a 55 dB ring around it. */
const sq = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0], [x0, y0]]; // clockwise = Esri outer
export const NOISE_FIXTURE = {
  features: [
    { attributes: { db_low: 70, lden: '75.00' }, geometry: { rings: [sq(16.6, 49.19, 16.61, 49.2)] } },
    // 55 dB band: outer square with the 70 dB square cut out (hole, counter-clockwise)
    { attributes: { db_low: 55, lden: '60.00' }, geometry: { rings: [sq(16.59, 49.18, 16.62, 49.21), [...sq(16.6, 49.19, 16.61, 49.2)].reverse()] } },
  ],
};
export const fakeNoiseFetch = (async () => new Response(JSON.stringify(NOISE_FIXTURE))) as unknown as typeof fetch;
