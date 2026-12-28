import { expect, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

export function collectConsoleErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

export function trackRequests(page: Page) {
  const requests: Array<{ url: string; status: number | null }> = [];
  page.on('response', (r) => requests.push({ url: r.url(), status: r.status() }));
  page.on('requestfailed', (r) => requests.push({ url: r.url(), status: null }));
  return requests;
}

/** Waits until MapLibre has a loaded style, our overlays exist, and all tiles are idle. */
export async function waitForMapReady(page: Page) {
  await page.waitForFunction(
    () => {
      const m = (window as unknown as { __bceMap?: any }).__bceMap;
      return !!m && m.isStyleLoaded() && !!m.getLayer('bce-infra-separated_path') && !!m.getSource('openmaptiles') && m.areTilesLoaded();
    },
    null,
    { timeout: 60_000 },
  );
  // wait for an idle frame
  await page.evaluate(
    () =>
      new Promise<void>((res) => {
        const m = (window as unknown as { __bceMap: any }).__bceMap;
        if (m.loaded()) res();
        else m.once('idle', () => res());
        setTimeout(res, 10_000);
      }),
  );
}

export async function renderedCounts(page: Page) {
  return page.evaluate(() => {
    const m = (window as unknown as { __bceMap: any }).__bceMap;
    const out: Record<string, number> = {};
    for (const f of m.queryRenderedFeatures()) {
      const k = f.source === 'openmaptiles' ? `omt:${f.sourceLayer}` : f.source;
      out[k] = (out[k] ?? 0) + 1;
    }
    return out;
  });
}

/** Analyses the pixels of a PNG screenshot of the map. */
export function analysePixels(buf: Buffer) {
  const png = PNG.sync.read(buf);
  const counts = new Map<number, number>();
  const total = png.width * png.height;
  for (let i = 0; i < png.data.length; i += 4 * 7) {
    // quantize to 5 bits/channel
    const key = ((png.data[i] >> 3) << 10) | ((png.data[i + 1] >> 3) << 5) | (png.data[i + 2] >> 3);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const sampled = Math.ceil(png.data.length / (4 * 7));
  const dominant = Math.max(...counts.values()) / sampled;
  return { width: png.width, height: png.height, total, uniqueColors: counts.size, dominantShare: dominant };
}

export async function expectNoAccessBlocked(page: Page, requests: Array<{ url: string }>) {
  expect(requests.filter((r) => r.url.includes('tile.openstreetmap.org')), 'no OSM standard tile requests').toHaveLength(0);
  await expect(page.getByText(/Access blocked/i)).toHaveCount(0);
}

/** The panel with map modes, layers and tools ("Mapa" on the map). */
export async function openMenu(page: Page) {
  const button = page.getByTestId('menu-button');
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(page.getByTestId('menu-panel')).toBeVisible();
}

/** The menu with the switches of single layers unfolded. */
export async function openLayers(page: Page) {
  await openMenu(page);
  const fold = page.getByTestId('layers-toggle');
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  await expect(page.getByTestId('map-layers')).toBeVisible();
}

export async function openTool(page: Page, id: 'gpx' | 'stairs' | 'settings') {
  await openMenu(page);
  await page.getByTestId(`tool-${id}`).click();
}

/** The city infrastructure on the drawn cycling map, for tests of these; by default there are only cycle routes on photos. */
export const CITY_MAP = { showInfra: true, showCycleRoutes: false, basemapId: 'bce-cycling' };

/** Starts with these settings saved from an earlier visit; what the test changes later survives a reload. */
export async function startWith(page: Page, state: Record<string, unknown>) {
  await page.addInitScript((s) => {
    if (!localStorage.getItem('bce-settings-v1')) localStorage.setItem('bce-settings-v1', JSON.stringify({ state: s, version: 10 }));
  }, state);
}

/** Closes the settings. */
export async function closeSettings(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: /^(Hotovo|Done)$/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

export async function pickBasemap(page: Page, name: RegExp) {
  await openTool(page, 'settings');
  await page.getByTestId('basemap-select').click();
  await page.getByRole('option', { name }).click();
  await closeSettings(page);
}

export async function pickLook(page: Page, look: 'day' | 'night') {
  await openTool(page, 'settings');
  await page.getByTestId(`look-${look}`).click();
  await closeSettings(page);
}

/** Back, panel by panel, to the home screen. */
export async function goHome(page: Page) {
  for (let i = 0; i < 4 && !(await page.getByTestId('home-panel').isVisible()); i++) await page.getByTestId('panel-back').click();
  await expect(page.getByTestId('home-panel')).toBeVisible();
}
