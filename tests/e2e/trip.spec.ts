import { test, expect } from '@playwright/test';
import { collectConsoleErrors, goHome, waitForMapReady } from './helpers';

test('route screen: stops, profile linked to the map, save and reopen', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await waitForMapReady(page);
  await page.getByTestId('plan-trip').click();
  await page.getByTestId('load-example').click();
  await page.getByTestId('planner-trip').click({ timeout: 90_000 });

  const panel = page.getByTestId('trip-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('trip-stats')).toContainText(/\d+,\d km/);
  await expect(page.getByTestId('trip-row-start')).toBeVisible();
  await expect(page.getByTestId('trip-row-end')).toBeVisible();

  // the route stands out: the map under it steps back and the variants not chosen are gone
  const map = () => page.evaluate(() => {
    const m = (window as any).__bceMap;
    return { veil: m.getPaintProperty('bce-route-veil', 'background-opacity'), variants: m.getLayoutProperty('bce-candidates', 'visibility') };
  });
  expect(await map()).toEqual({ veil: 0.5, variants: 'none' });

  // the profile moves the point on the map
  await expect(page.getByTestId('trip-marker')).toHaveCount(0);
  await page.getByTestId('trip-slider').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('trip-marker')).toBeVisible();
  await expect(page.getByTestId('trip-readout')).toContainText('m n. m.');
  // and the list moves the profile
  await page.getByTestId('trip-row-end').click();
  const slider = page.getByTestId('trip-slider');
  await expect(slider).toHaveValue((await slider.getAttribute('max'))!);
  await page.screenshot({ path: 'tests/screenshots/trip.png' });

  await page.getByTestId('trip-save').click();
  await expect(page.getByTestId('trip-save')).toHaveCount(0);
  const title = await page.getByTestId('trip-title').innerText();
  await page.getByTestId('trip-back').click();
  await expect(page.getByTestId('planner-panel')).toBeVisible();
  await goHome(page);
  await page.getByTestId('saved-trip').click();
  await expect(page.getByTestId('trip-title')).toHaveText(title);
  expect(errors).toEqual([]);
});
