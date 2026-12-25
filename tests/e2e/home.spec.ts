import { test, expect } from '@playwright/test';
import { collectConsoleErrors, openMenu, waitForMapReady } from './helpers';

test.use({ permissions: ['geolocation'], geolocation: { latitude: 49.2003, longitude: 16.6081 } });

test('home: set a place, ride to it, switch the map mode', async ({ page }) => {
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

  // modes switch the map layers
  await openMenu(page);
  await page.getByTestId('mode-trip').click();
  await expect(page.getByTestId('mode-trip')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => (window as any).__bceMap.getLayoutProperty('bce-infra-shared_path', 'visibility'))).toBe('none');
  await page.getByTestId('mode-commute').click();
  await expect.poll(() => page.evaluate(() => (window as any).__bceMap.getLayoutProperty('bce-infra-shared_path', 'visibility'))).toBe('visible');

  // places survive a reload
  await page.reload();
  await expect(page.getByTestId('place-work')).toContainText(/~\d+,\d km/);
  expect(errors).toEqual([]);
});
