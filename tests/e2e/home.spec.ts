import { test, expect } from '@playwright/test';
import { collectConsoleErrors, openMenu, waitForMapReady } from './helpers';

test.use({ permissions: ['geolocation'], geolocation: { latitude: 49.2003, longitude: 16.6081 } });

test('home: set a place, ride to it, switch the map layers', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await waitForMapReady(page);

  // an unset place opens the dialog; the map centre becomes its position
  await page.evaluate(() => (window as any).__bceMap.jumpTo({ center: [16.62, 49.21], zoom: 14 }));
  await page.getByTestId('place-work').click();
  await expect(page.getByTestId('place-save')).toBeDisabled();
  await page.getByTestId('place-map-center').click();
  await page.getByTestId('place-save').click();
  await expect(page.getByTestId('place-work')).toContainText(/~\d+,\d km/); // estimate from the device location
  await expect(page.getByTestId('pin-work')).toBeVisible();

  // a click opens the route screen with the variants
  await page.getByTestId('place-work').click();
  await expect(page.getByTestId('planner-panel')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('candidate').first()).toBeVisible({ timeout: 90_000 });
  await page.screenshot({ path: 'tests/screenshots/route-variants.png' });
  // back home the place shows the real numbers, and leads to the same route again
  await page.getByTestId('panel-back').click();
  await expect(page.getByTestId('place-work')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('place-work')).toContainText(/^[^~]*\d+,\d km/, { timeout: 90_000 });
  await page.screenshot({ path: 'tests/screenshots/home-route.png' });
  await page.getByTestId('place-work').click();
  await expect(page.getByTestId('candidate').first()).toBeVisible();
  await page.getByTestId('panel-back').click();
  await page.getByTestId('route-clear').click();
  await expect(page.getByTestId('place-work')).toHaveAttribute('aria-pressed', 'false');

  // favourites: any number of them, inside their own fold
  await page.getByTestId('favorites-toggle').click();
  for (const name of ['Hospoda', 'Přehrada']) {
    await page.getByTestId('place-add').click();
    await page.getByTestId('place-name').fill(name);
    await page.getByTestId('place-map-center').click();
    await page.getByTestId('place-save').click();
    await expect(page.locator('#favorites')).toContainText(name);
  }
  await page.getByTestId('favorites-toggle').click();
  await expect(page.locator('#favorites')).toHaveCount(0);

  // the main layers are switched right in the menu, each on its own
  await openMenu(page);
  await expect(page.getByTestId('main-layers').locator('input')).toHaveCount(4);
  const shown = (id: string) => page.evaluate((l) => (window as any).__bceMap.getLayoutProperty(l, 'visibility'), id);
  await expect.poll(() => shown('bce-infra-shared_path')).toBe('none');
  await page.getByTestId('infra-switch').click();
  await expect.poll(() => shown('bce-infra-shared_path')).toBe('visible');
  expect(await shown('bce-cycle-routes')).toBe('visible');
  await page.getByTestId('cycle-routes-switch').click();
  await expect.poll(() => shown('bce-cycle-routes')).toBe('none');

  // places survive a reload
  await page.reload();
  await expect(page.getByTestId('place-work')).toContainText(/~\d+,\d km/);
  expect(errors).toEqual([]);
});

test('home: advice from the forecast, a loop for the time there is, more saved routes', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  const noon = new Date();
  noon.setHours(12, 5, 0, 0);
  await page.clock.setFixedTime(noon);
  const start = new Date(noon);
  start.setMinutes(0, 0, 0);
  const hours = Array.from({ length: 24 }, (_, i) => ({ time: new Date(start.getTime() + i * 3_600_000).toISOString(), temperature: 12, windSpeed: 2, windFrom: 0, precipitation: i === 3 || i === 4 ? 2 : 0, symbol: 'cloudy' }));
  await page.route('**/api/weather**', (r) => r.fulfill({ json: { location: [16.6, 49.2], updatedAt: null, attribution: '', hours } }));
  let asked: any = null;
  const line = [[16.6081, 49.2003], [16.62, 49.21], [16.63, 49.2], [16.6081, 49.2003]];
  await page.route('**/api/route', (r) => {
    asked = r.request().postDataJSON();
    return r.fulfill({ json: { provider: 'brouter', attribution: '', warnings: [], candidates: [{ id: 'loop-n', variant: 'n', variantCode: 'loop.n', coordinates: line, elevation: null, elevationInterval: null, distance: 15800, targetDistance: 16000, duration: 3000, provider: 'brouter' }] } });
  });
  await page.addInitScript((l) => {
    const savedRoutes = ['A', 'B', 'C', 'D'].map((name) => ({ id: name, name: `Trasa ${name}`, savedAt: '', kind: 'calculated', lines: [l], waypoints: [], distance: 5000 }));
    if (!localStorage.getItem('bce-settings-v1')) localStorage.setItem('bce-settings-v1', JSON.stringify({ state: { savedRoutes }, version: 8 }));
  }, line);
  await page.goto('/');
  await waitForMapReady(page);
  await expect(page.getByTestId('ride-advice')).toHaveText('Ano, do 15:00. Pak déšť.');
  await expect(page.getByTestId('saved-trip')).toContainText('Trasa A');
  await expect(page.getByTestId('saved-other')).toHaveCount(2);
  await page.screenshot({ path: 'tests/screenshots/home-advice.png' });
  // one slider, shown as time and distance
  await page.getByTestId('loop-slider').getByRole('slider').focus();
  await page.keyboard.press('Home');
  await expect(page.getByTestId('loop-value')).toHaveText('19 min · 5 km');
  await page.keyboard.press('End');
  await expect(page.getByTestId('loop-value')).toHaveText('6 h 15 min · 100 km');
  await page.getByTestId('loop-60').click();
  await expect(page.getByTestId('candidate')).toHaveCount(1, { timeout: 20_000 });
  expect(asked).toMatchObject({ roundTrip: true, targetDistance: 16000 });
  expect(asked.waypoints).toHaveLength(1);
  await page.getByTestId('panel-back').click();
  await page.getByTestId('saved-other').first().click();
  await expect(page.getByTestId('trip-panel')).toBeVisible();
  expect(errors).toEqual([]);
});

test('home: a loop can start from the map centre or one of my places', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  let asked: any = null;
  await page.route('**/api/route', (r) => {
    asked = r.request().postDataJSON();
    return r.fulfill({ json: { provider: 'brouter', attribution: '', warnings: [], candidates: [] } });
  });
  await page.goto('/');
  await waitForMapReady(page);
  await expect(page.getByTestId('loop-from')).toContainText('Moje poloha');
  await page.evaluate(() => (window as any).__bceMap.jumpTo({ center: [16.62, 49.21], zoom: 14 }));
  await page.getByTestId('place-work').click();
  await page.getByTestId('place-map-center').click();
  await page.getByTestId('place-save').click();
  await page.evaluate(() => (window as any).__bceMap.jumpTo({ center: [16.65, 49.22], zoom: 14 }));
  for (const [name, lon] of [['Práce', 16.62], ['Střed mapy', 16.65]] as const) {
    asked = null;
    await page.getByTestId('loop-from').click();
    await page.getByRole('option', { name }).click();
    // the map moves with a planned loop, so its centre is set again
    await page.evaluate(() => (window as any).__bceMap.jumpTo({ center: [16.65, 49.22], zoom: 14 }));
    await page.getByTestId('loop-30').click();
    await expect.poll(() => asked?.waypoints?.[0]?.[0]).toBeCloseTo(lon, 3);
    await page.getByTestId('panel-back').click();
  }
  expect(errors).toEqual([]);
});
