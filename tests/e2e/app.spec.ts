import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { DOMParser } from '@xmldom/xmldom';
import { CITY_MAP, analysePixels, collectConsoleErrors, expectNoAccessBlocked, goHome, openLayers, openTool, pickBasemap, pickLook, renderedCounts, startWith, trackRequests, waitForMapReady } from './helpers';

const GPX = 'tests/fixtures/rullerovo-riviera.gpx';

test.beforeEach(({ page }) => startWith(page, CITY_MAP));

test.describe('Brno Cycle Explorer – desktop', () => {
  test('real basemap, official overlay, toggles, GPX import/analysis, export, no console errors', async ({ page }, info) => {
    const errors = collectConsoleErrors(page);
    const requests = trackRequests(page);
    await page.goto('/');

    // 1–4: map container has size and MapLibre initialises with the OpenFreeMap style
    const box = await page.getByTestId('map-container').boundingBox();
    expect(box!.width).toBeGreaterThan(600);
    expect(box!.height).toBeGreaterThan(400);
    await waitForMapReady(page);
    const style = await page.evaluate(() => (window as any).__bceMap.getStyle().sources.openmaptiles?.url ?? '');
    expect(style).toContain('openfreemap.org');

    // 5: basemap really renders streets, water, landuse and labels (vector features in the viewport)
    const counts = await renderedCounts(page);
    console.log('Rendered features:', JSON.stringify(counts));
    expect(counts['omt:transportation'] ?? 0, 'streets rendered').toBeGreaterThan(200);
    expect(counts['omt:water'] ?? 0, 'water (Svratka/Svitava) rendered').toBeGreaterThan(0);
    // label glyphs (fonts) load separately from the tiles, so labels can appear a moment after "ready"
    await expect
      .poll(async () => {
        const c = await renderedCounts(page);
        return (c['omt:place'] ?? 0) + (c['omt:transportation_name'] ?? 0);
      }, { message: 'labels rendered', timeout: 15_000 })
      .toBeGreaterThan(5);
    // in our own font, served by the app
    const letters = requests.filter((r) => /\/0-255[^/]*\.pbf/.test(r.url));
    expect(letters.length).toBeGreaterThan(0);
    expect(letters.every((r) => r.url.startsWith(new URL(page.url()).origin)), 'letters come from the app').toBe(true);
    const tileResponses = requests.filter((r) => r.url.includes('tiles.openfreemap.org') && /\/\d+\/\d+\/\d+\.pbf/.test(r.url));
    expect(tileResponses.length).toBeGreaterThan(3);
    expect(tileResponses.every((r) => r.status === 200 || r.status === 304)).toBe(true);

    // 6: no "Access blocked" placeholder tiles and no tile.openstreetmap.org usage
    await expectNoAccessBlocked(page, requests);

    // pixel-level check of the rendered map (not just "an image exists")
    const shot = await page.getByTestId('map-container').screenshot();
    const px = analysePixels(shot);
    console.log('Pixel analysis:', JSON.stringify(px));
    expect(px.uniqueColors, 'map has rich detail').toBeGreaterThan(150);
    expect(px.dominantShare, 'map is not a blank/uniform image').toBeLessThan(0.6);

    // 7: official infrastructure overlay is loaded
    await openLayers(page);
    await expect(page.getByTestId('feature-count')).toContainText(/\d{3}/);
    // replacing the city data by hand is offered only where the server allows it (DATA_IMPORT)
    const { dataImport } = await page.evaluate(() => fetch('/api/config').then((r) => r.json()));
    await expect(page.getByTestId('infra-import')).toHaveCount(dataImport ? 1 : 0);
    expect(counts['bce-infra'] ?? 0).toBeGreaterThan(100);

    // click a real infrastructure feature → original attributes shown
    const pt = await page.evaluate(() => {
      const m = (window as any).__bceMap;
      const f = m.queryRenderedFeatures({ layers: ['bce-infra-shared_path'] }).find((x: any) => x.geometry.type === 'LineString' && x.geometry.coordinates.length >= 2);
      const c = f.geometry.coordinates;
      const a = m.project(c[0]);
      const b = m.project(c[1]);
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    });
    await page.getByTestId('map-container').click({ position: pt });
    await expect(page.getByTestId('feature-inspector')).toContainText('typ_opatreni');
    await expect(page.getByTestId('feature-inspector')).toContainText('datum_exportu');
    await page.getByLabel('Zavřít detail').click();

    await expect(page.getByTestId('route-color-button')).toHaveCount(0); // only with a route

    // 8: toggle a category off and on
    const before = await page.evaluate(() => (window as any).__bceMap.queryRenderedFeatures({ layers: ['bce-infra-shared_path'] }).length);
    expect(before).toBeGreaterThan(0);
    await page.getByTestId('layers-toggle').click(); // single layers are folded in the menu
    await page.getByTestId('toggle-shared_path').click();
    await expect.poll(() => page.evaluate(() => (window as any).__bceMap.getLayoutProperty('bce-infra-shared_path', 'visibility'))).toBe('none');
    await expect.poll(() => page.evaluate(() => (window as any).__bceMap.queryRenderedFeatures({ layers: ['bce-infra-shared_path'] }).length)).toBe(0);
    const zoomBefore = await page.evaluate(() => (window as any).__bceMap.getZoom());
    await page.getByTestId('toggle-shared_path').click();
    await expect.poll(() => page.evaluate(() => (window as any).__bceMap.getLayoutProperty('bce-infra-shared_path', 'visibility'))).toBe('visible');
    expect(await page.evaluate(() => (window as any).__bceMap.getZoom())).toBe(zoomBefore); // map state preserved

    // 9–10: import GPX and verify statistics are calculated
    await openTool(page, 'gpx');
    await page.getByTestId('gpx-input').setInputFiles(GPX);
    await expect(page.getByTestId('gpx-name')).toHaveText('Rullerovo nábřeží – Riviéra');
    const stats = page.getByTestId('route-stats').first();
    await expect(stats).toBeVisible();
    await expect(page.getByTestId('route-total').first()).toHaveText(/^\d+,\d km$/);
    await expect(page.getByTestId('reconciliation').first()).toContainText('rozdíl 0.000 m');
    const groupText = await page.getByTestId('group-table').first().innerText();
    console.log('GPX analysis:\n' + groupText);
    expect(groupText).toMatch(/Oddělené cyklostezky/);
    await expect(page.getByTestId('analysis-panel')).toBeVisible();
    await page.waitForTimeout(1200);
    const routeRendered = await page.evaluate(() => (window as any).__bceMap.queryRenderedFeatures({ layers: ['bce-route-matched', 'bce-route-unmatched'] }).length);
    expect(routeRendered).toBeGreaterThan(0);

    // click a section in the table → explanation shown
    await page.locator('[data-testid="analysis-panel"] tbody tr').first().click();
    await expect(page.getByTestId('section-detail')).toContainText('Proč:');
    await page.waitForTimeout(900);
    await page.screenshot({ path: 'tests/screenshots/desktop-gpx-analysis.png' });

    // direction of travel: arrows along the route and a start dot
    const dir = await page.evaluate(() => {
      const m = (window as any).__bceMap;
      return {
        image: m.hasImage('bce-arrow'),
        arrows: m.queryRenderedFeatures({ layers: ['bce-route-arrows'] }).length,
        start: m.queryRenderedFeatures({ layers: ['bce-route-start'] }).length,
      };
    });
    expect(dir.image).toBe(true);
    expect(dir.arrows).toBeGreaterThan(3);
    expect(dir.start).toBe(1);

    // street names stay readable: every overlay sits below the basemap's first label layer
    const order = await page.evaluate(() => {
      const layers = (window as any).__bceMap.getStyle().layers as Array<{ id: string; type: string }>;
      const firstLabel = layers.findIndex((l) => l.type === 'symbol' && !l.id.startsWith('bce-'));
      const lastOverlay = Math.max(...layers.map((l, i) => (l.id.startsWith('bce-') ? i : -1)));
      return { firstLabel, lastOverlay };
    });
    expect(order.firstLabel).toBeGreaterThan(0);
    expect(order.lastOverlay).toBeLessThan(order.firstLabel);

    // transparency slider: user-set opacity applies to the layers, a planned route stays solid
    const layerOpacity = () => page.evaluate(() => (window as any).__bceMap.getPaintProperty('bce-infra-selected', 'line-opacity'));
    const routeOpacity = () => page.evaluate(() => (window as any).__bceMap.getPaintProperty('bce-route-matched', 'line-opacity') ?? 1);
    await page.getByTestId('menu-button').click();
    const slider = page.getByTestId('opacity-panel').getByRole('slider');
    await slider.focus();
    await page.keyboard.press('Home');
    await expect.poll(layerOpacity).toBeCloseTo(0.75 * 0.15, 5);
    expect(await routeOpacity()).toBe(1);
    expect(await page.evaluate(() => (window as any).__bceMap.getPaintProperty('bce-infra-shared_path', 'line-opacity'))).toBeLessThan(0.2);
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
    await expect.poll(layerOpacity).toBeCloseTo(0.75 * 0.45, 5);
    await expect(page.getByTestId('opacity-panel')).toContainText('45 %');
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'tests/screenshots/desktop-see-through.png' });
    await page.keyboard.press('End');
    await expect.poll(layerOpacity).toBe(0.75);
    expect(await routeOpacity()).toBe(1);
    await page.getByTestId('menu-button').click();
    await expect(page.getByTestId('opacity-panel')).toBeHidden();

    // plain route colour ⇄ smart colours by infrastructure
    const paint = (layer: string, prop: string) => page.evaluate(([l, p]) => (window as any).__bceMap.getPaintProperty(l, p), [layer, prop]);
    await page.getByTestId('route-color-button').click();
    await page.getByTestId('route-color-simple').click();
    await expect.poll(() => paint('bce-route-matched', 'line-color')).toBe('#d3122d');
    expect(await paint('bce-route-unmatched', 'line-color')).toBe('#d3122d');
    expect(await paint('bce-route-unmatched', 'line-dasharray')).toEqual([1, 0]);
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'tests/screenshots/desktop-route-simple.png' });

    // slope colours from the elevation tiles, with a legend; hover shows the gradient
    await page.getByTestId('route-color-slope').click();
    await expect(page.getByTestId('slope-legend')).toContainText('km', { timeout: 60_000 });
    await expect.poll(() => page.evaluate(() => (window as any).__bceMap.getLayoutProperty('bce-route-class', 'visibility'))).toBe('visible');
    const slope = await page.evaluate(async () => {
      const m = (window as any).__bceMap;
      const runs = (await m.getSource('bce-route-class').getData()).features ?? [];
      return { runs: runs.length, classes: [...new Set(runs.map((f: any) => f.properties.classId))].length, matched: m.getLayoutProperty('bce-route-matched', 'visibility') };
    });
    expect(slope.runs).toBeGreaterThan(1);
    expect(slope.classes).toBeGreaterThan(1); // the Riviera route is not flat
    expect(slope.matched).toBe('none');
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'tests/screenshots/desktop-route-slope.png' });

    // traffic noise along the route (server-side lookup in the city noise map), with a legend
    await page.getByTestId('route-color-noise').click();
    await expect(page.getByTestId('route-noise-legend')).toContainText('km', { timeout: 30_000 });
    await expect
      .poll(() => page.evaluate(async () => ((await (window as any).__bceMap.getSource('bce-route-class').getData()).features ?? []).map((f: any) => f.properties.classId).join()))
      .toMatch(/db\d\d|quiet/);
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'tests/screenshots/desktop-route-noise.png' });

    await page.getByTestId('route-color-smart').click();
    await expect.poll(() => paint('bce-route-matched', 'line-color')).toEqual(['get', 'color']);
    expect(await paint('bce-route-unmatched', 'line-dasharray')).toEqual([1.2, 1]);
    expect(await page.evaluate(() => (window as any).__bceMap.getLayoutProperty('bce-route-matched', 'visibility'))).toBe('visible');
    await page.getByTestId('route-color-button').click();

    // 11: export GPX and validate XML
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('gpx-export').click()]);
    const xml = readFileSync((await download.path())!, 'utf8');
    const errorsXml: string[] = [];
    const doc = new DOMParser({ onError: (_l: string, m: string) => errorsXml.push(m) } as any).parseFromString(xml, 'application/xml');
    expect(errorsXml).toEqual([]);
    expect(doc.documentElement.nodeName).toBe('gpx');
    expect(doc.documentElement.getAttribute('version')).toBe('1.1');
    expect(doc.documentElement.getAttribute('xmlns')).toBe('http://www.topografix.com/GPX/1/1');
    const pts = doc.getElementsByTagName('trkpt');
    expect(pts.length).toBeGreaterThan(100);
    for (let i = 0; i < pts.length; i++) {
      const lat = Number(pts[i].getAttribute('lat'));
      const lon = Number(pts[i].getAttribute('lon'));
      expect(lat).toBeGreaterThan(49);
      expect(lon).toBeGreaterThan(16);
    }
    info.attach('exported.gpx', { body: xml, contentType: 'application/gpx+xml' });

    // overview screenshot
    await page.getByLabel('Zavřít detail úseku').click();
    await goHome(page);
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'tests/screenshots/desktop-overview.png' });

    // 12: no JavaScript errors in the console
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('switching basemap preserves overlays and view', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await waitForMapReady(page);
    const center = await page.evaluate(() => (window as any).__bceMap.getCenter().toArray());
    await pickBasemap(page, /Tmavá/);
    await expect(page.getByTestId('map-container')).toHaveAttribute('data-basemap', 'ofm-dark');
    await waitForMapReady(page);
    const counts = await renderedCounts(page);
    expect(counts['omt:transportation'] ?? 0).toBeGreaterThan(100);
    expect(counts['bce-infra'] ?? 0).toBeGreaterThan(100);
    expect(await page.evaluate(() => (window as any).__bceMap.getCenter().toArray())).toEqual(center);
    await page.screenshot({ path: 'tests/screenshots/desktop-dark.png' });
    await pickBasemap(page, /Cyklo/);
    await expect(page.getByTestId('map-container')).toHaveAttribute('data-basemap', 'bce-cycling-night');
    // hill shading is added again after the switch, off by default
    await waitForMapReady(page);
    expect(await page.evaluate(() => !!(window as any).__bceMap.getLayer('bce-hillshade'))).toBe(true);
    expect(await page.evaluate(() => (window as any).__bceMap.getLayoutProperty('bce-hillshade', 'visibility'))).toBe('none');
    expect(errors).toEqual([]);
  });

  test('CyclOSM basemap: images under our layers', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await waitForMapReady(page);
    await pickBasemap(page, /CyclOSM/);
    await expect(page.getByTestId('map-container')).toHaveAttribute('data-basemap', 'cyclosm');
    await page.waitForFunction(() => (window as any).__bceMap.getLayer('raster-map') && (window as any).__bceMap.isSourceLoaded('bce-raster'), null, { timeout: 60_000 });
    const ids: string[] = await page.evaluate(() => (window as any).__bceMap.getStyle().layers.map((l: { id: string }) => l.id));
    expect(ids.indexOf('bce-cycle-routes-casing')).toBeGreaterThan(ids.indexOf('raster-map'));
    // the signs of the routes are ours, the basemap has no labels to put them under
    expect(ids).toContain('bce-cycle-refs');
    await page.screenshot({ path: 'tests/screenshots/desktop-cyclosm.png' });
    expect(errors).toEqual([]);
  });

  test('night sheet switches the interface and the topo map, contours are drawn', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await waitForMapReady(page);
    const map = page.getByTestId('map-container');
    const land = () => page.evaluate(() => (window as any).__bceMap.getPaintProperty('background', 'background-color'));
    const contours = () => page.evaluate(() => (window as any).__bceMap.queryRenderedFeatures({ layers: ['bce-contour-lines'] }).length);
        await expect(map).toHaveAttribute('data-basemap', 'bce-cycling-night');
    await pickBasemap(page, /Topo/);
    await expect(map).toHaveAttribute('data-basemap', 'bce-topo-night');
    await expect.poll(land).toBe('#232726');
    await waitForMapReady(page);
    await expect.poll(contours, { timeout: 30_000 }).toBeGreaterThan(10);
    await page.screenshot({ path: 'tests/screenshots/desktop-night.png' });
    await pickLook(page, 'day');
    await expect(map).toHaveAttribute('data-basemap', 'bce-topo');
    await expect.poll(land).toBe('#fbfbf8');
    await waitForMapReady(page);
    await expect.poll(contours, { timeout: 30_000 }).toBeGreaterThan(10);
    // the choice of day is remembered after a reload
    await page.reload();
    await expect(map).toHaveAttribute('data-basemap', 'bce-topo');
    expect(errors).toEqual([]);
  });

  test('cycling basemap, relief shading, 3D terrain and hover focus', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await waitForMapReady(page);
    // night (default) and day sheet of the same basemap
    await expect(page.getByTestId('map-container')).toHaveAttribute('data-basemap', 'bce-cycling-night');
    await waitForMapReady(page);
    expect(await page.evaluate(() => (window as any).__bceMap.getPaintProperty('background', 'background-color'))).toBe('#1a1c1f');
    await page.screenshot({ path: 'tests/screenshots/desktop-cycling-night.png' });
    await pickLook(page, 'day');
    await page.getByTestId('panel-back').click();
    await expect(page.getByTestId('map-container')).toHaveAttribute('data-basemap', 'bce-cycling');
    await waitForMapReady(page);
    const info = await page.evaluate(() => {
      const m = (window as any).__bceMap;
      const layers = m.getStyle().layers.map((l: any) => l.id);
      return {
        motorway: m.getPaintProperty('road_motorway', 'line-color'),
        poiHidden: m.getLayoutProperty('poi_r20', 'visibility'),
        hillshade: layers.indexOf('bce-hillshade'),
        firstRoad: layers.findIndex((id: string) => /^(tunnel|road|bridge)_/.test(id)),
        firstOverlay: layers.indexOf('bce-infra-casing'),
      };
    });
    expect(info.motorway).toBe('#ffffff');
    expect(info.poiHidden).toBe('none');
    expect(info.hillshade).toBeGreaterThan(0);
    expect(info.hillshade).toBeLessThan(info.firstRoad); // relief never greys out streets
    expect(info.hillshade).toBeLessThan(info.firstOverlay);
    await page.screenshot({ path: 'tests/screenshots/desktop-cycling.png' });

    // hover focus: the hovered lane is redrawn on top, the others dim
    const pt = await page.evaluate(() => {
      const m = (window as any).__bceMap;
      const f = m.queryRenderedFeatures({ layers: ['bce-infra-separated_path'] }).find((x: any) => x.geometry.type === 'LineString' && x.geometry.coordinates.length >= 2);
      const c = f.geometry.coordinates;
      const a = m.project(c[0]);
      const b = m.project(c[1]);
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    });
    const opacity = () => page.evaluate(() => (window as any).__bceMap.getPaintProperty('bce-infra-separated_path', 'line-opacity'));
    const before = await opacity();
    await page.getByTestId('map-container').hover({ position: pt });
    await expect.poll(opacity).toBeLessThan(before);
    await page.mouse.move(5, 5);
    await expect.poll(opacity).toBe(before);

    // 3D terrain on: tilted camera, off: flat again (persisted setting, so switch back)
    await openLayers(page);
    await page.getByTestId('terrain-3d-switch').click();
    await expect.poll(() => page.evaluate(() => !!(window as any).__bceMap.getTerrain())).toBe(true);
    await expect.poll(() => page.evaluate(() => (window as any).__bceMap.getPitch())).toBeGreaterThan(50);
    // (no full-load wait in 3D: headless Chromium renders WebGL on the CPU, ~1.5 s per 3D frame)
    await page.getByTestId('terrain-3d-switch').click();
    await expect.poll(() => page.evaluate(() => (window as any).__bceMap.getPitch())).toBe(0);
    expect(await page.evaluate(() => (window as any).__bceMap.getTerrain())).toBeNull();
    expect(errors).toEqual([]);
  });

  test('a GPX file dropped on the side panel is loaded', async ({ page }) => {
    await page.goto('/');
    await waitForMapReady(page);
    await openTool(page, 'gpx');
    await page.evaluate((text) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([text], 'dropped.gpx'));
      const el = document.querySelector('[data-testid="gpx-pick"]')!;
      for (const type of ['dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
    }, readFileSync(GPX, 'utf8'));
    await expect(page.getByTestId('gpx-name')).toHaveText('Rullerovo nábřeží – Riviéra');
  });

  test('side panel and legend can be put away, aerial basemap', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await waitForMapReady(page);
    const width = async () => (await page.getByTestId('map-container').boundingBox())!.width;
    const before = await width();
    // the handle lies on the map: its hover must not let the map through
    await page.getByTestId('sidebar-toggle').hover();
    await expect(page.getByTestId('sidebar-toggle')).toHaveCSS('background-color', /^rgb\(/);
    await page.getByTestId('sidebar-toggle').click();
    await expect(page.getByTestId('sidebar')).toBeHidden();
    await expect.poll(width).toBeGreaterThan(before + 300);
    // it is remembered, and opening something brings it back
    await page.reload();
    await expect(page.getByTestId('sidebar')).toBeHidden();
    await page.getByTestId('menu-button').click();
    await expect(page.getByTestId('map-legend')).toBeVisible();
    await expect(page.getByTestId('legend-toggle')).toHaveCount(0);

    await pickBasemap(page, /ČÚZK/);
    await page.waitForFunction(() => (window as any).__bceMap.getLayer('aerial') && (window as any).__bceMap.isSourceLoaded('bce-aerial'), null, { timeout: 60_000 });
    await page.screenshot({ path: 'tests/screenshots/desktop-aerial.png' });

    await page.getByTestId('menu-button').click();
    await page.getByTestId('legend-toggle').click();
    await expect(page.getByTestId('legend-card')).toContainText('Oddělená cyklostezka');
    await page.getByTestId('legend-toggle').click();
    await expect(page.getByTestId('legend-card')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('noise map layer and weather chip', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await waitForMapReady(page);
    // weather: chip with the temperature, panel with the hours and the MET Norway credit
    await expect(page.getByTestId('weather-chip')).toContainText('°', { timeout: 30_000 });
    await page.getByTestId('weather-chip').click();
    await expect(page.getByTestId('weather-panel')).toContainText('MET Norway');
    expect(await page.getByTestId('weather-panel').locator('tr').count()).toBeGreaterThanOrEqual(20);
    await page.getByTestId('weather-days').click();
    expect(await page.getByTestId('weather-days-table').locator('tr').count()).toBeGreaterThanOrEqual(5);
    // the nearest days open to show their hours, one at a time
    const day = page.getByTestId('weather-day').last();
    await day.click();
    await expect(day).toHaveAttribute('aria-expanded', 'true');
    expect(await page.getByTestId('weather-day-hours').locator('tr').count()).toBeGreaterThanOrEqual(2);
    await day.click();
    await expect(page.getByTestId('weather-day-hours')).toHaveCount(0);
    await page.getByTestId('weather-chip').click();

    // noise map: off by default, switch in the map layers panel; tiles from our API render polygons
    expect(await page.evaluate(() => (window as any).__bceMap.getLayoutProperty('bce-noise-fill', 'visibility'))).toBe('none');
    await openLayers(page);
    await page.getByTestId('noise-switch').click();
    await page.getByTestId('menu-button').click();
    await expect(page.getByTestId('noise-legend')).toBeVisible();
    await page.evaluate(() => (window as any).__bceMap.jumpTo({ center: [16.6068, 49.1951], zoom: 14 }));
    await expect
      .poll(() => page.evaluate(() => (window as any).__bceMap.queryRenderedFeatures({ layers: ['bce-noise-fill'] }).length), { timeout: 30_000 })
      .toBeGreaterThan(5);
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'tests/screenshots/desktop-noise-map.png' });
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('live traffic layer: no requests while off, jams and incidents with legend and hover', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    let trafficCalls = 0;
    const at = new Date().toISOString();
    await page.route('**/api/traffic', (route) => {
      trafficCalls++;
      return route.fulfill({
        json: {
          updatedAt: at,
          jams: [
            { id: 'j1', level: 4, speed: 6, delay: 240, length: 600, street: 'Husova', at, coordinates: [[16.6015, 49.1925], [16.6045, 49.1945], [16.6075, 49.196]] },
            { id: 'j2', level: 2, speed: 25, delay: 70, length: 400, street: '3833', at, coordinates: [[16.595, 49.2], [16.6, 49.203]] },
          ],
          incidents: [
            { id: 'a1', kind: 'accident', subtype: 'ACCIDENT_MINOR', street: 'Údolní', at, position: [16.6068, 49.1985] },
            { id: 'h1', kind: 'hazard', subtype: 'HAZARD_ON_ROAD_LANE_CLOSED', street: 'Kounicova', at, position: [16.5985, 49.2045] },
          ],
          skipped: { local: 3, noDelay: 1, offRoad: 0, duplicate: 2 },
          attribution: 'Doprava: město Brno, data Waze (CC BY 4.0)',
        },
      });
    });
    await page.goto('/');
    await waitForMapReady(page);
    await page.waitForTimeout(1500);
    expect(trafficCalls).toBe(0); // the layer is off by default: no polling

    await openLayers(page);
    await page.getByTestId('traffic-switch').click();
    await page.getByTestId('menu-button').click();
    await expect(page.getByTestId('traffic-status')).toContainText('2 kolony');
    await expect(page.getByTestId('traffic-status')).toContainText('2 události');
    await expect(page.getByTestId('traffic-legend')).toContainText('4 nevěrohodná hlášení skryta');
    // the legend folds behind its title and stays so; the layer goes on
    await page.getByTestId('traffic-legend-toggle').click();
    await expect(page.getByTestId('traffic-status')).toBeHidden();
    expect(await page.evaluate(() => (window as any).__bceMap.getLayoutProperty('bce-traffic-jams', 'visibility'))).toBe('visible');
    await page.getByTestId('traffic-legend-toggle').click();
    await expect(page.getByTestId('traffic-status')).toBeVisible();
    expect(trafficCalls).toBe(1);

    await page.evaluate(() => (window as any).__bceMap.jumpTo({ center: [16.603, 49.198], zoom: 15 }));
    const rendered = () =>
      page.evaluate(() => {
        const m = (window as any).__bceMap;
        return { jams: m.queryRenderedFeatures({ layers: ['bce-traffic-jams'] }).length, incidents: m.queryRenderedFeatures({ layers: ['bce-traffic-incidents'] }).length };
      });
    await expect.poll(async () => (await rendered()).incidents).toBeGreaterThanOrEqual(1);
    expect((await rendered()).jams).toBeGreaterThanOrEqual(1);

    // hover an incident dot: tooltip with kind, subtype and street
    const pt = await page.evaluate(() => {
      const m = (window as any).__bceMap;
      const p = m.project([16.6068, 49.1985]);
      const r = m.getCanvas().getBoundingClientRect();
      return { x: r.left + p.x, y: r.top + p.y };
    });
    await page.mouse.move(pt.x, pt.y);
    await expect(page.getByText('Nehoda · lehká · Údolní')).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'tests/screenshots/desktop-traffic.png' });

    // switching off hides both layers
    await openLayers(page);
    await page.getByTestId('traffic-switch').click();
    await expect.poll(() => page.evaluate(() => (window as any).__bceMap.getLayoutProperty('bce-traffic-jams', 'visibility'))).toBe('none');
    expect(await page.evaluate(() => (window as any).__bceMap.getLayoutProperty('bce-traffic-incidents', 'visibility'))).toBe('none');
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('blocked basemap provider shows a visible error with retry (never a silent blank map)', async ({ page }) => {
    await page.route('**/tiles.openfreemap.org/styles/**', (r) => r.abort('blockedbyclient'));
    await page.goto('/');
    await expect(page.getByTestId('basemap-error')).toBeVisible();
    await expect(page.getByTestId('basemap-error')).toContainText('Mapový podklad se nepodařilo načíst');
    await page.unroute('**/tiles.openfreemap.org/styles/**');
    await page.getByRole('button', { name: 'Zkusit znovu' }).click();
    await expect(page.getByTestId('basemap-error')).toBeHidden();
    await waitForMapReady(page);
    expect((await renderedCounts(page))['omt:transportation'] ?? 0).toBeGreaterThan(100);
  });

  test('planner warns about a closure or accident reported on a route variant', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    // two straight variants east of the centre: the first passes a reported closure, the second does not
    const line = (lat: number) => Array.from({ length: 21 }, (_, i) => [16.6 + i * 0.001, lat]);
    const cand = (id: string, lat: number) => ({ id, variant: 'test', variantCode: 'brouter.pleasant', coordinates: line(lat), elevation: null, elevationInterval: null, distance: 1460, duration: 300, provider: 'brouter' });
    await page.route('**/api/route', (r) => r.fulfill({ json: { provider: 'brouter', attribution: '', candidates: [cand('a', 49.19), cand('b', 49.2)], warnings: [] } }));
    const at = new Date().toISOString();
    await page.route('**/api/traffic', (r) =>
      r.fulfill({
        json: {
          updatedAt: at,
          jams: [],
          incidents: [
            { id: 'c1', kind: 'closure', subtype: '', street: 'Křenová', at, position: [16.6138, 49.19008] }, // ~9 m from variant a, 1 km in
            { id: 'h1', kind: 'hazard', subtype: 'HAZARD_ON_ROAD_OBJECT', street: 'Cejl', at, position: [16.605, 49.1903] }, // ~33 m: outside
          ],
          skipped: { local: 0, noDelay: 0, offRoad: 0, duplicate: 0 },
          attribution: '',
        },
      }),
    );
    await page.goto('/');
    await waitForMapReady(page);
    await page.getByTestId('plan-trip').click();
    const map = page.getByTestId('map-container');
    await map.click({ position: { x: 500, y: 400 } });
    await map.click({ position: { x: 700, y: 420 } });
    const cards = page.getByTestId('candidate');
    await expect(cards).toHaveCount(2, { timeout: 30_000 });
    const warnings = page.getByTestId('candidate-traffic');
    await expect(warnings).toHaveCount(1);
    await expect(warnings).toHaveText('Na trase: Uzavírka · Křenová (1,0 km)');
    await page.screenshot({ path: 'tests/screenshots/desktop-planner-traffic.png' });
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('example route: waypoints are geocoded positions; routing engine (BRouter by default) follows real roads', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await waitForMapReady(page);
    await page.getByTestId('plan-trip').click();
    const cfg = await page.evaluate(() => fetch('/api/config').then((r) => r.json()));
    await page.getByTestId('load-example').click();
    await expect(page.locator('.bce-waypoint')).toHaveCount(7);
    if (!cfg.routing.available) {
      test.info().annotations.push({ type: 'limitation', description: 'Routing provider not configured' });
      return;
    }
    const res = await Promise.race([
      page.getByTestId('candidates').waitFor({ timeout: 90_000 }).then(() => 'ok'),
      page.locator('[data-sonner-toast]').filter({ hasText: /Směrovací server|nedostupn/ }).waitFor({ timeout: 90_000 }).then(() => 'error'),
    ]);
    if (res === 'error') {
      test.info().annotations.push({ type: 'limitation', description: 'Public Valhalla routing server unavailable during test' });
      test.skip(true, 'Valhalla routing server unavailable');
    }
    const cand = page.getByTestId('candidates');
    // at most three choices at first, the best one selected
    expect(await page.getByTestId('candidate').count()).toBeLessThanOrEqual(3);
    await expect(cand.locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(page.getByTestId('analysis-panel')).toHaveCount(0); // numbers and sections only on demand
    await page.getByTestId('plan-details-toggle').click();
    // the calculated route is much longer than the straight-line polygon of the waypoints and has many vertices
    const geom = await page.evaluate(() => {
      const m = (window as any).__bceMap;
      const src = m.getSource('bce-route');
      return (src._data?.features ?? src.serialize().data.features).reduce((s: number, f: any) => s + f.geometry.coordinates.length, 0);
    });
    expect(geom).toBeGreaterThan(200);
    await expect(page.getByTestId('route-stats')).toBeVisible();
    await page.waitForTimeout(1200);
    // default engine BRouter: unverified sections are described with OSM data, clearly labelled
    if (cfg.routing.defaultEngine === 'brouter') {
      await expect(page.getByTestId('osm-breakdown')).toContainText('podle OpenStreetMap');
      // a planned route starts with the section table collapsed
      await expect(page.locator('[data-testid="analysis-panel"] [aria-expanded="false"]')).toBeVisible();
      await page.getByRole('button', { name: 'Rozbalit analýzu', exact: true }).click();
      const osmRow = page.locator('[data-testid="analysis-panel"] tbody tr', { hasText: 'OSM:' }).first();
      await expect(osmRow).toBeVisible();
      await osmRow.click();
      await expect(page.getByTestId('section-osm')).toContainText('highway=');
      await expect(page.getByTestId('section-osm')).toContainText('Nejde o oficiální záznam');
      await page.getByLabel('Zavřít detail úseku').click();
    }
    await page.screenshot({ path: 'tests/screenshots/desktop-example-route.png' });
    // planned route export
    await page.getByTestId('planner-more').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('planner-export').click()]);
    const xml = readFileSync((await download.path())!, 'utf8');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(doc.getElementsByTagName('wpt').length).toBe(7);
    expect(doc.getElementsByTagName('trkpt').length).toBeGreaterThan(200);
    expect(errors).toEqual([]);
  });
});

test('loop of a chosen length: one start point + target km → loops in several directions', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await waitForMapReady(page);
  const cfg = await page.evaluate(() => fetch('/api/config').then((r) => r.json()));
  test.skip(!cfg.routing.available, 'routing not configured');
  await page.getByTestId('plan-trip').click();
  // the chosen way of planning can be read: its text is not the colour of its background
  const chosen = page.getByRole('group', { name: 'Režim plánování' }).locator('[aria-pressed="true"]');
  const [ink, paper] = await chosen.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  expect(ink).not.toBe(paper);
  await page.getByText('Okruh (návrat do startu)').click();
  const slider = page.getByTestId('loop-length').getByRole('slider');
  await slider.focus();
  // 25 km default → 15 km
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('loop-length')).toContainText('15 km');
  await expect(page.getByTestId('planner-status')).toContainText('start okruhu');
  // one tap = the start; loops are proposed automatically
  const box = (await page.getByTestId('map-container').boundingBox())!;
  const p = await page.evaluate(() => (window as any).__bceMap.project([16.6428, 49.2104]));
  await page.mouse.click(box.x + p.x, box.y + p.y);
  const cand = page.getByTestId('candidates');
  await expect(cand).toContainText('Okruh na', { timeout: 120_000 });
  // the first loop can be used while the others are still coming
  if (await page.getByTestId('more-loops').isVisible()) await expect(page.getByTestId('plan-edit').or(page.getByTestId('plan-done'))).toBeEnabled();
  await expect(page.getByTestId('more-loops')).toBeHidden({ timeout: 120_000 });
  const kms = await cand.getByTestId('candidate-km').allInnerTexts();
  const values = kms.map((s) => s.match(/^(\d+),(\d) km$/)).filter(Boolean).map((m) => Number(`${m![1]}.${m![2]}`));
  console.log('loop lengths (km):', values.join(', '));
  expect(values.length).toBeGreaterThanOrEqual(2);
  for (const v of values) {
    expect(v).toBeGreaterThan(15 * 0.75);
    expect(v).toBeLessThan(15 * 1.25);
  }
  await expect(cand).toContainText('cíl 15,0 km');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'tests/screenshots/desktop-loops.png' });
  expect(errors).toEqual([]);
});

test('a tap on the map changes the plan only while planning; the route can be turned around', async ({ page }) => {
  const line = (lat: number) => Array.from({ length: 21 }, (_, i) => [16.6 + i * 0.001, lat]);
  await page.route('**/api/route', (r) =>
    r.fulfill({ json: { provider: 'brouter', attribution: '', candidates: [{ id: 'a', variant: 'test', variantCode: 'brouter.trekking', coordinates: line(49.19), elevation: null, elevationInterval: null, distance: 1460, duration: 300, provider: 'brouter' }], warnings: [] } }),
  );
  await page.goto('/');
  await waitForMapReady(page);
  const map = page.getByTestId('map-container');
  const points = page.locator('.bce-waypoint');
  await map.click({ position: { x: 480, y: 500 } });
  await expect(points).toHaveCount(0); // home: taps only inspect
  await page.getByTestId('plan-trip').click();
  await map.click({ position: { x: 500, y: 400 } });
  await map.click({ position: { x: 700, y: 420 } });
  await expect(page.getByTestId('candidate')).toHaveCount(1, { timeout: 30_000 });
  await map.click({ position: { x: 600, y: 600 } });
  await expect(points).toHaveCount(2); // the finished route stays as it is
  await page.getByTestId('plan-edit').click();
  await map.click({ position: { x: 600, y: 600 } });
  await expect(points).toHaveCount(3);
  await expect(page.getByTestId('waypoint-list').locator('li')).toHaveCount(3);
  await page.getByTestId('plan-done').click();
  await expect(page.getByTestId('candidate')).toHaveCount(1, { timeout: 30_000 });
  const start = await points.first().getAttribute('title');
  await page.getByTestId('planner-more').click();
  await page.getByTestId('planner-reverse').click();
  await expect(points.last()).toHaveAttribute('title', start!);
});

test('side panel can be resized by dragging or the keyboard; the width is remembered', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  const sidebar = page.getByTestId('sidebar');
  const width = async () => Math.round((await sidebar.boundingBox())!.width);
  const canvas = () => page.evaluate(() => (window as any).__bceMap.getCanvas().clientWidth);
  expect(await width()).toBe(400);
  const canvasBefore = await canvas();
  const handle = (await page.getByTestId('sidebar-resizer').boundingBox())!;
  await page.mouse.move(handle.x + 4, 400);
  await page.mouse.down();
  await page.mouse.move(handle.x + 154, 400, { steps: 5 });
  await page.mouse.up();
  expect(await width()).toBe(550);
  await expect.poll(canvas).toBe(canvasBefore - 150); // the map follows
  await page.getByTestId('sidebar-resizer').focus();
  await page.keyboard.press('ArrowLeft');
  expect(await width()).toBe(530);
  await page.reload();
  await waitForMapReady(page);
  expect(await width()).toBe(530);
  await page.getByTestId('sidebar-resizer').dblclick();
  expect(await width()).toBe(400);
});
