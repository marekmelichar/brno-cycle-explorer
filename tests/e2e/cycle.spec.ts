import { expect, test, type Page } from '@playwright/test';
import { CITY_MAP, collectConsoleErrors, openLayers, openMenu, startWith, waitForMapReady } from './helpers';

/**
 * Cycling overlay from OSM. Uses the real archive of the running API, so it needs the release
 * "cycle-tiles" (or CYCLE_TILES_URL pointing at a local build, see README).
 */
const layer = (page: Page, id: string) => page.evaluate((l) => (window as any).__bceMap.queryRenderedFeatures({ layers: [l] }).length, id);
const visibility = (page: Page, id: string) => page.evaluate((l) => ((window as any).__bceMap.getLayer(l) ? (window as any).__bceMap.getLayoutProperty(l, 'visibility') : 'absent'), id);
const jump = (page: Page, center: [number, number], zoom: number) => page.evaluate(([c, z]) => (window as any).__bceMap.jumpTo({ center: c, zoom: z }), [center, zoom] as const);

async function toggle(page: Page, id: 'routes' | 'surface' | 'poi' | 'spots' | 'trails') {
  await openLayers(page);
  await page.getByTestId(`cycle-${id}-switch`).click();
  await page.getByTestId('menu-button').click();
}

/** Clicks the middle of a rendered feature of the layer that lies well inside the map. */
async function clickFeature(page: Page, id: string) {
  const at = await page.evaluate((l) => {
    const m = (window as any).__bceMap;
    const r = m.getCanvas().getBoundingClientRect();
    for (const f of m.queryRenderedFeatures({ layers: [l] })) {
      const lines = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.type === 'Point' ? [f.geometry.coordinates] : f.geometry.coordinates];
      for (const c of lines) {
        const p = m.project(c[Math.floor(c.length / 2)]);
        const el = document.elementFromPoint(r.left + p.x, r.top + p.y);
        if (el === m.getCanvas() && m.queryRenderedFeatures([p.x, p.y], { layers: [l] }).length) return { x: r.left + p.x, y: r.top + p.y };
      }
    }
    return null;
  }, id);
  expect(at, `a clickable feature in ${id}`).not.toBeNull();
  await page.mouse.click(at!.x, at!.y);
}

test('a first visit shows aerial photos with the marked cycle routes and nothing else', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await expect(page.getByTestId('map-container')).toHaveAttribute('data-basemap', 'cuzk-aerial');
  await waitForMapReady(page);
  await expect.poll(() => layer(page, 'bce-cycle-routes'), { timeout: 30_000 }).toBeGreaterThan(0);
  for (const id of ['bce-infra-shared_path', 'bce-cycle-surface-paved', 'bce-cycle-poi', 'bce-cycle-spots', 'bce-cycle-trail-easy', 'bce-noise-fill', 'bce-traffic-jams', 'bce-hillshade'])
    expect(await visibility(page, id), id).toBe('none');
  await page.screenshot({ path: 'tests/screenshots/desktop-default.png' });

  // the city layer switched on is still on after a reload
  await openLayers(page);
  await page.getByTestId('infra-switch').click();
  await page.reload();
  await waitForMapReady(page);
  await expect.poll(() => visibility(page, 'bce-infra-shared_path')).toBe('visible');
  expect(errors, errors.join('\n')).toEqual([]);
});

test.describe('cycling overlay (OSM)', () => {
  test.beforeEach(({ page }) => startWith(page, CITY_MAP));

  test('requests nothing until a layer is switched on', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (r) => r.url().includes('/api/cycle/') && requests.push(r.url()));
    await page.goto('/');
    await waitForMapReady(page);
    await page.waitForTimeout(1000);
    expect(requests).toEqual([]);
    expect(await visibility(page, 'bce-cycle-routes')).toBe('absent');
    await expect(page.getByTestId('cycle-hint-toggle')).toHaveCount(0);
  });

  test('cycle routes: numbers, detail, basemap switch, saved choice', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await waitForMapReady(page);
    await toggle(page, 'routes');
    await jump(page, [16.62, 49.185], 13);
    await expect.poll(() => layer(page, 'bce-cycle-routes'), { timeout: 30_000 }).toBeGreaterThan(0);
    await openMenu(page);
    await expect(page.getByTestId('map-legend')).toContainText('Značená cyklotrasa');
    await expect(page.getByTestId('cycle-data-date')).toContainText('OpenStreetMap');
    await page.getByTestId('menu-button').click();
    await clickFeature(page, 'bce-cycle-routes');
    await expect(page.getByTestId('cycle-detail-routes')).toContainText('Cyklotras');
    await page.screenshot({ path: 'tests/screenshots/desktop-cycle-routes.png' });

    // the planned route and the street names stay above
    const order = await page.evaluate(() => (window as any).__bceMap.getStyle().layers.map((l: any) => l.id));
    expect(order.indexOf('bce-cycle-routes')).toBeLessThan(order.indexOf('bce-infra-casing'));
    expect(order.indexOf('bce-cycle-poi')).toBeLessThan(order.indexOf('bce-route-casing'));

    // survives a basemap switch, and a reload
    await page.evaluate(() => {
      const m = (window as any).__bceMap;
      m.setStyle(m.getStyle(), { diff: false });
    });
    await expect.poll(() => visibility(page, 'bce-cycle-routes'), { timeout: 30_000 }).toBe('visible');
    await page.reload();
    await waitForMapReady(page);
    await expect.poll(() => visibility(page, 'bce-cycle-routes')).toBe('visible');
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('MTB circuits are told apart from signed routes; the cycling map draws ways and quiet contours', async ({ page }) => {
    await page.goto('/');
    await waitForMapReady(page);
    await toggle(page, 'routes');
    await openMenu(page);
    await expect(page.getByTestId('map-legend')).toContainText('MTB okruh');
    await expect(page.getByTestId('map-legend')).toContainText('Polní a lesní cesta, nezpevněná');
    await expect(page.getByTestId('legend-zoom-note')).toContainText('po přiblížení');
    await page.getByTestId('menu-button').click();
    await jump(page, [16.712, 49.212], 13.2); // Mariánské údolí
    await expect.poll(() => layer(page, 'bce-cycle-far-other'), { timeout: 30_000 }).toBeGreaterThan(0);
    await jump(page, [16.712, 49.212], 14.3);
    for (const id of ['bce-cycle-mtb', 'bce-way-unpaved', 'bce-contour-lines']) await expect.poll(() => layer(page, id), { timeout: 30_000 }).toBeGreaterThan(0);
    await clickFeature(page, 'bce-cycle-mtb');
    await expect(page.getByTestId('cycle-detail-routes')).toContainText('Okruh');
    await page.screenshot({ path: 'tests/screenshots/desktop-cycle-mtb.png' });
  });

  test('surface: four classes, detail', async ({ page }) => {
    await page.goto('/');
    await waitForMapReady(page);
    await toggle(page, 'surface');
    await jump(page, [16.58, 49.205], 15);
    await expect.poll(() => layer(page, 'bce-cycle-surface-paved'), { timeout: 30_000 }).toBeGreaterThan(0);
    await openMenu(page);
    await expect(page.getByTestId('map-legend')).toContainText('není v OSM');
    await page.getByTestId('menu-button').click();
    await clickFeature(page, 'bce-cycle-surface-paved');
    await expect(page.getByTestId('cycle-detail-surface')).toContainText('Povrch');
    await page.screenshot({ path: 'tests/screenshots/desktop-cycle-surface.png' });
  });

  test('stops: zoom hint, filter by type, detail with a Google Maps link', async ({ page }) => {
    await page.goto('/');
    await waitForMapReady(page);
    await jump(page, [16.608, 49.195], 11);
    await toggle(page, 'poi');
    await page.getByTestId('cycle-hint-toggle').click();
    await expect(page.getByTestId('cycle-zoom-hint')).toContainText('po přiblížení');
    await page.getByTestId('cycle-hint-zoom').click();
    await expect(page.getByTestId('cycle-hint-toggle')).toHaveCount(0);
    await jump(page, [16.608, 49.195], 16.5);
    await expect.poll(() => layer(page, 'bce-cycle-poi'), { timeout: 30_000 }).toBeGreaterThan(5);

    await page.getByTestId('menu-button').click();
    for (const t of ['water', 'cafe', 'pub', 'bike_shop', 'repair', 'parking', 'station']) await page.getByTestId(`cycle-poi-${t}`).click();
    await page.getByTestId('menu-button').click();
    await expect
      .poll(() => page.evaluate(() => [...new Set((window as any).__bceMap.queryRenderedFeatures({ layers: ['bce-cycle-poi'] }).map((f: any) => f.properties.type))]))
      .toEqual(['restaurant']);
    await clickFeature(page, 'bce-cycle-poi');
    await expect(page.getByTestId('cycle-detail-poi')).toContainText('Otevírací doba');
    await expect(page.getByTestId('cycle-google-link')).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\/search\/.+\/@49\./);
    await page.screenshot({ path: 'tests/screenshots/desktop-cycle-stops.png' });
  });

  test('bike spots and trails: legend, detail, route to a spot', async ({ page }) => {
    await page.goto('/');
    await waitForMapReady(page);
    await toggle(page, 'spots');
    await toggle(page, 'trails');
    await openMenu(page);
    await expect(page.getByTestId('map-legend')).toContainText('Pumptrack');
    await expect(page.getByTestId('map-legend')).toContainText('Lehký trail');
    await page.getByTestId('menu-button').click();

    await jump(page, [16.608, 49.314], 14); // forest north of Brno
    await expect.poll(() => layer(page, 'bce-cycle-trail-easy'), { timeout: 30_000 }).toBeGreaterThan(0);
    await clickFeature(page, 'bce-cycle-trail-easy');
    await expect(page.getByTestId('cycle-detail-trail')).toContainText('Obtížnost');
    await page.screenshot({ path: 'tests/screenshots/desktop-cycle-trails.png' });

    await jump(page, [16.664, 49.203], 15);
    await expect.poll(() => layer(page, 'bce-cycle-spots'), { timeout: 30_000 }).toBeGreaterThan(0);
    await clickFeature(page, 'bce-cycle-spots');
    await expect(page.getByTestId('cycle-detail-poi')).toContainText('Pumptrack Vinohrady');
    await expect(page.getByTestId('spot-go')).toBeVisible();
    await page.screenshot({ path: 'tests/screenshots/desktop-cycle-spots.png' });
  });

  test('failing tiles: a clear message, the rest of the map works, retry recovers', async ({ page }) => {
    let broken = true;
    await page.route('**/api/cycle/tiles.pmtiles', (r) => (broken ? r.fulfill({ status: 503, json: { code: 'data_unavailable' } }) : r.continue()));
    await page.goto('/');
    await waitForMapReady(page);
    await toggle(page, 'routes');
    await expect(page.getByTestId('cycle-status')).toContainText('Zbytek mapy funguje dál', { timeout: 30_000 });
    expect(await layer(page, 'bce-infra-separated_path')).toBeGreaterThan(0);
    await expect(page.getByTestId('basemap-error')).toHaveCount(0);
    broken = false;
    await page.getByTestId('cycle-retry').click();
    await expect.poll(() => layer(page, 'bce-cycle-routes'), { timeout: 30_000 }).toBeGreaterThan(0);
    await expect(page.getByTestId('cycle-status')).toHaveCount(0);
  });

  test('the legend in the menu follows the switches', async ({ page }) => {
    await page.goto('/');
    await waitForMapReady(page);
    await openMenu(page);
    const legend = page.getByTestId('map-legend');
    await expect(legend.getByRole('listitem')).toHaveCount(5);
    await expect(legend).toContainText('Oddělená cyklostezka');
    await page.getByTestId('infra-switch').click();
    await page.getByTestId('cycle-routes-switch').click();
    await page.getByTestId('cycle-poi-switch').click();
    await expect(legend.getByRole('listitem')).toHaveText(['Značená cyklotrasa']);
    await expect(page.getByTestId('cycle-poi-filter')).toBeVisible();
    await page.getByTestId('cycle-routes-switch').click();
    await page.getByTestId('cycle-poi-switch').click();
    await page.getByTestId('cycle-surface-switch').click();
    await expect(legend.getByRole('listitem')).toHaveCount(4);
    await expect(legend).toContainText('Gravel');
    await expect(page.getByTestId('cycle-poi-filter')).toHaveCount(0);
  });

  test('phone: switches and legend fit the screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await waitForMapReady(page);
    await openLayers(page);
    await page.getByTestId('cycle-poi-switch').click();
    await expect(page.getByTestId('cycle-poi-filter')).toBeVisible();
    await page.getByTestId('cycle-poi-station').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'tests/screenshots/mobile-cycle-panel.png' });
    await page.getByTestId('menu-button').click();
    await page.getByTestId('cycle-hint-toggle').click();
    const box = (await page.getByTestId('cycle-zoom-hint').boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  });
});
