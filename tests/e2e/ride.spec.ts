import { expect, test, type Page } from '@playwright/test';
import { collectConsoleErrors, openTool, waitForMapReady } from './helpers';

// a hand-made route, so the test needs no router: 3.3 km to the north-east with one climb
const LINE = Array.from({ length: 61 }, (_, i) => [16.6 + i * 0.0005, 49.19 + i * 0.0003]);
const ROUTE = {
  provider: 'brouter', attribution: '', warnings: [],
  candidates: [{ id: 'a', variant: 'a', variantCode: 'brouter.trekking', coordinates: LINE, elevation: LINE.map((_, i) => 210 + i), elevationInterval: null, distance: 3300, duration: 600, provider: 'brouter' }],
};

test.use({ viewport: { width: 390, height: 844 }, permissions: ['geolocation'], geolocation: { longitude: LINE[0][0], latitude: LINE[0][1], accuracy: 8 } });

const moveTo = (page: Page, i: number, dx = 0) => page.context().setGeolocation({ longitude: LINE[i][0] + dx, latitude: LINE[i][1], accuracy: 8 });
const left = async (page: Page) => parseFloat((await page.getByTestId('ride-left').innerText()).replace(',', '.'));

async function openPlan(page: Page, route: object = ROUTE) {
  await page.route('**/api/route', (r) => r.fulfill({ json: route }));
  await page.goto(`/?wp=${LINE[0]};${LINE[60]}&n=Start|Konec`);
  await waitForMapReady(page);
  await page.getByRole('button', { name: 'Rozbalit panel', exact: true }).click();
}

test('ride: what is left goes down, survives a reload, ends at the finish', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await openPlan(page);
  await page.getByTestId('planner-ride').click();
  await expect(page.getByTestId('ride-marker')).toBeVisible();
  await expect.poll(() => left(page)).toBeCloseTo(3.3, 1);
  // one row on a phone; the arrow opens the rest
  await expect(page.getByTestId('ride-profile')).toHaveCount(0);
  expect((await page.getByTestId('ride-sheet').boundingBox())!.height).toBeLessThan(110);
  await page.screenshot({ path: 'tests/screenshots/mobile-ride-compact.png' });
  await page.getByTestId('ride-details').click();
  await expect(page.getByTestId('ride-profile')).toBeVisible();
  await expect(page.getByTestId('ride-status')).toContainText('m nahoru');
  await expect(page.getByTestId('menu-button')).toHaveCount(0);

  await moveTo(page, 30);
  await expect.poll(() => left(page)).toBeCloseTo(1.7, 0);
  await expect.poll(() => page.evaluate(() => Math.round((window as any).__bceMap.getBearing()))).toBeGreaterThan(20); // the way ahead is up
  await expect(page.locator('.maplibregl-ctrl-attrib')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: 'tests/screenshots/mobile-ride.png' });
  const half = await left(page);

  await moveTo(page, 30, 0.01);
  await expect(page.getByTestId('ride-status')).toContainText('mimo trasu');
  expect(await left(page)).toBe(half);

  await moveTo(page, 30);
  await expect(page.getByTestId('ride-status')).toContainText('m nahoru');
  await page.reload();
  await expect.poll(() => left(page), { timeout: 30_000 }).toBeCloseTo(half, 1);

  await moveTo(page, 60);
  await expect(page.getByTestId('ride-finished')).toBeVisible();
  await page.getByTestId('ride-done').click();
  await expect(page.getByTestId('trip-panel')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__bceMap.getBearing())).toBe(0);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('ride: moving the map stops following, one button returns; stops and profile stay available', async ({ page }) => {
  await openPlan(page);
  await page.getByTestId('planner-trip').click();
  await page.getByTestId('trip-ride').click();
  await expect(page.getByTestId('ride-marker')).toBeVisible();
  await expect(page.getByTestId('ride-follow')).toHaveCount(0);
  await page.mouse.move(200, 250);
  await page.mouse.down();
  await page.mouse.move(120, 330, { steps: 5 });
  await page.mouse.up();
  const follow = page.getByTestId('ride-follow');
  await expect(follow).toHaveText(''); // an icon only, the name is for screen readers
  await expect(follow).toHaveAccessibleName('Sledovat mě');
  await follow.click();
  await expect(page.getByTestId('ride-follow')).toHaveCount(0);
  const end = page.getByTestId('ride-end');
  await expect(end).toHaveText(''); // an icon only as well
  await expect(end).toHaveAccessibleName('Ukončit');
  await end.click();
  await expect(page.getByTestId('trip-panel')).toBeVisible();
});

test('ride: the next turn is shown and announced, a new way from here replaces the route until the end', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.addInitScript(() => {
    const said: string[] = ((window as any).said = []);
    Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [{ lang: 'cs-CZ' }], speak: (u: { text: string }) => said.push(u.text), cancel: () => undefined } });
    (window as any).SpeechSynthesisUtterance = class { constructor(public text: string) {} };
  });
  await openPlan(page, { ...ROUTE, candidates: [{ ...ROUTE.candidates[0], turns: [{ i: 20, kind: 'left' }, { i: 40, kind: 'right' }] }] });
  await page.getByTestId('planner-ride').click();
  await expect(page.getByTestId('ride-turn')).toContainText('1,1 km');
  const said = () => page.evaluate(() => ((window as any).said as string[]).join(' | '));
  await moveTo(page, 19);
  await expect.poll(said).toMatch(/Za \d+ metrů vlevo/);
  await moveTo(page, 20);
  await expect.poll(said).toContain('Teď vlevo');
  await moveTo(page, 21);
  await expect(page.getByTestId('ride-turn').getByRole('img', { name: 'vpravo' })).toBeVisible();
  await page.screenshot({ path: 'tests/screenshots/mobile-ride-turn.png' });

  // off the route: the new way starts at the rider and leads to the same end
  const bypass = [[LINE[21][0] + 0.01, LINE[21][1]], [LINE[60][0] + 0.005, LINE[40][1]], LINE[60]];
  let asked: { waypoints: number[][] } | null = null;
  await page.unroute('**/api/route');
  await page.route('**/api/route', (r) => {
    asked = r.request().postDataJSON();
    return r.fulfill({ json: { ...ROUTE, candidates: [{ ...ROUTE.candidates[0], coordinates: bypass, elevation: [210, 220, 230], distance: 1700 }] } });
  });
  await moveTo(page, 21, 0.01);
  await page.getByTestId('ride-reroute').click();
  await expect(page.getByTestId('ride-reroute')).toHaveCount(0);
  await expect.poll(() => left(page)).toBeCloseTo(1.7, 0);
  expect(asked!.waypoints).toHaveLength(2);
  expect(asked!.waypoints[0][0]).toBeCloseTo(LINE[21][0] + 0.01, 5);
  await page.getByTestId('ride-voice').click();
  await expect(page.getByTestId('ride-voice')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('ride-end').click();
  await expect(page.locator('[data-testid="candidate"][aria-pressed="true"]')).toContainText('3,3 km'); // the plan stayed
  expect(errors, errors.join('\n')).toEqual([]);
});

test('ride: the route keeps the colours of the plan and is recalculated on its own after leaving it', async ({ page }) => {
  await openPlan(page);
  const colours = () => page.evaluate(() => {
    const map = (window as any).__bceMap;
    return { classes: map.getLayoutProperty('bce-route-class', 'visibility'), matched: map.getPaintProperty('bce-route-matched', 'line-color') };
  });
  await expect.poll(async () => (await colours()).classes).toBe('visible');
  const planned = await colours();
  await page.getByTestId('planner-ride').click();
  await expect(page.getByTestId('ride-marker')).toBeVisible();
  await moveTo(page, 20);
  await expect.poll(() => left(page)).toBeLessThan(2.5);
  expect(await colours()).toEqual(planned);

  let calls = 0;
  await page.unroute('**/api/route');
  await page.route('**/api/route', (r) => {
    calls++;
    return r.fulfill({ json: { ...ROUTE, candidates: [{ ...ROUTE.candidates[0], coordinates: [[LINE[21][0] + 0.01, LINE[21][1]], LINE[60]], elevation: [210, 230], distance: 1500 }] } });
  });
  await moveTo(page, 21, 0.01);
  await expect(page.getByTestId('ride-reroute')).toBeVisible();
  await expect(page.getByTestId('ride-reroute')).toHaveCount(0, { timeout: 20_000 }); // nobody pressed it
  await expect.poll(() => left(page)).toBeCloseTo(1.5, 1);
  expect(calls).toBe(1);
  await expect.poll(async () => (await colours()).classes).toBe('visible');
});

test('ride: what was ridden is recorded, summed up and kept in the diary', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await openPlan(page, { ...ROUTE, candidates: [{ ...ROUTE.candidates[0], osm: [{ from: 0, to: 3300, tags: { highway: 'cycleway' } }] }] });
  await page.getByTestId('planner-ride').click();
  await expect(page.getByTestId('ride-marker')).toBeVisible();
  // real speed: a faster move is a jump of the GPS and is not recorded
  for (let i = 1; i <= 6; i++) {
    await page.waitForTimeout(2300);
    await moveTo(page, i);
  }
  await page.waitForTimeout(500);
  await page.getByTestId('ride-end').click();
  await expect(page.getByTestId('ride-detail-distance')).toHaveText('0,3 km');
  await expect(page.getByTestId('ride-detail-gaps')).toHaveCount(0);
  await expect(page.getByTestId('ride-detail-cars')).toContainText('Mimo auta');
  await expect.poll(() => page.evaluate(() => (window as any).__bceMap.getSource('bce-track')?.serialize().data.features.length)).toBe(1);
  await page.screenshot({ path: 'tests/screenshots/mobile-ride-summary.png' });
  const download = page.waitForEvent('download');
  await page.getByTestId('ride-gpx').click();
  expect((await download).suggestedFilename()).toMatch(/\.gpx$/);
  await page.getByTestId('ride-name').fill('Ranní vyjížďka');
  await page.getByTestId('ride-name').press('Enter');
  await expect(page.getByTestId('panel-title')).toHaveText('Ranní vyjížďka');

  await page.getByTestId('ride-photo-file').setInputFiles('apps/web/public/icon-512.png');
  await expect(page.getByTestId('ride-photo')).toHaveAttribute('src', /^blob:/);
  await page.goto('/');
  await page.getByTestId('my-rides').click();
  await expect(page.getByTestId('ride-row-photo')).toBeVisible();
  await expect(page.getByTestId('rides-week')).toContainText('0,3 km');
  await expect(page.getByTestId('rides-total')).toContainText('1 jízda');
  await expect(page.getByTestId('rides-cars')).toContainText('Mimo auta');
  await page.screenshot({ path: 'tests/screenshots/mobile-rides.png' });
  // all rides on the map; a tap on the way opens the ride
  await page.getByTestId('rides-map').click();
  const middle = LINE[3];
  const spot = () => page.evaluate(([lng, lat]) => {
    const map = (window as any).__bceMap;
    const p = map.project([lng, lat]);
    return !map.isMoving() && map.queryRenderedFeatures([p.x, p.y], { layers: ['bce-my-rides'] }).length ? { x: p.x, y: p.y } : null;
  }, middle);
  await expect.poll(spot, { timeout: 20_000 }).not.toBeNull();
  await page.screenshot({ path: 'tests/screenshots/mobile-my-map.png' });
  const at = (await spot())!;
  await page.mouse.click(at.x, at.y);
  await expect(page.getByTestId('panel-title')).toHaveText('Ranní vyjížďka');
  await page.getByTestId('ride-delete').click();
  await page.getByTestId('ride-delete-confirm').click();
  await expect(page.getByTestId('rides-empty')).toBeVisible();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('ride: the battery saver goes black between turns, a touch only lights it up, it is lit before a turn', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await openPlan(page, { ...ROUTE, candidates: [{ ...ROUTE.candidates[0], turns: [{ i: 30, kind: 'left' }, { i: 45, kind: 'right' }] }] });
  await page.getByTestId('planner-ride').click();
  await expect(page.getByTestId('ride-turn')).toBeVisible();
  const dark = page.getByTestId('ride-dark');
  await page.getByTestId('ride-saver').click();
  await expect(page.getByTestId('ride-saver')).toHaveAttribute('aria-pressed', 'true');
  await expect(dark).toHaveCount(0);
  await expect(dark).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('ride-dark-left')).toContainText('zbývá');
  await page.screenshot({ path: 'tests/screenshots/mobile-ride-dark.png' });
  await page.mouse.click(40, 40); // over the end button
  await expect(dark).toHaveCount(0);
  await expect(page.getByTestId('ride-marker')).toBeVisible();
  await expect(dark).toBeVisible({ timeout: 20_000 });
  await moveTo(page, 27); // under 200 m to the turn
  await expect(dark).toHaveCount(0);
  await moveTo(page, 32);
  await expect(dark).toBeVisible();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('full screen: the switch, the first touch after a reload, leaving it on purpose', async ({ page }) => {
  await page.goto('/');
  await waitForMapReady(page);
  const full = () => page.evaluate(() => !!document.fullscreenElement);
  const button = page.getByTestId('fullscreen-switch').locator('input');
  await openTool(page, 'settings');
  await button.click();
  await expect.poll(full).toBe(true);
  await expect(button).toBeChecked();
  await page.reload();
  await page.getByTestId('menu-button').click();
  await expect.poll(full).toBe(true);
  await page.getByTestId('tool-settings').click();
  await expect(button).toBeChecked();
  await page.evaluate(() => document.exitFullscreen());
  await expect(button).not.toBeChecked();
});

test.describe('without permission', () => {
  test.use({ permissions: [], geolocation: undefined });
  test('ride: a blocked location is explained and can be tried again', async ({ page }) => {
    await openPlan(page);
    await page.getByTestId('planner-ride').click();
    await expect(page.getByTestId('ride-status')).toContainText('Poloha je zakázaná');
    await expect(page.getByTestId('ride-retry')).toBeVisible();
    await page.getByTestId('ride-end').click();
    await expect(page.getByTestId('planner-panel')).toBeVisible();
  });
});
