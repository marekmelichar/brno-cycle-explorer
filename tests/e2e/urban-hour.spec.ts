import { test, expect } from '@playwright/test';
import { openMenu, startWith } from './helpers';

for (const mobile of [false, true]) {
  test('Urban hour returns to saved home and reuses the preview ' + (mobile ? 'mobile' : 'desktop'), async ({ page }) => {
    if (mobile) await page.setViewportSize({ width: 390, height: 844 });
    const home = [16.64, 49.215];
    await startWith(page, { places: [{ id: 'home', kind: 'home', name: null, position: home }] });
    const requests: unknown[] = [];
    await page.route('**/api/route', async route => {
      const body = route.request().postDataJSON();
      requests.push(body);
      const points = body.waypoints;
      const distance = mobile && points.length > 2 ? 20000 : 8000;
      await route.fulfill({ json: { provider: 'fixture', attribution: '', warnings: [], candidates: [{
        id: 'test', variant: 'test', coordinates: [...points, home], distance, duration: 1500,
        elevation: null, elevationInterval: null, provider: 'fixture',
      }] } });
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await openMenu(page);
    await page.getByTestId('urban-toggle').click();
    await expect(page.getByTestId('urban-calculate')).toBeDisabled();
    await expect(page.getByTestId('urban-need-spot')).toBeVisible();
    await page.getByTestId('urban-hour').screenshot({ path: `tests/screenshots/urban-need-spot-${mobile ? 'mobile' : 'desktop'}.png` });
    for (const name of ['Lesná', 'Vinohrady']) {
      await page.getByRole('button', { name: '+ Do okruhu · ' + name }).click();
    }
    await expect(page.getByTestId('urban-need-spot')).toHaveCount(0);
    await page.getByTestId('urban-calculate').click();
    const preview = page.getByTestId('urban-preview');
    await expect(preview).toContainText('30 min');
    await expect(preview).toContainText(mobile ? 'Vynecháno' : '13 min');
    await expect(preview).toContainText(mobile ? '25 min' : '12 min');
    await page.getByTestId('urban-open').click();
    await expect(page.getByTestId('urban-schedule')).toContainText('30 min');
    expect(requests).toHaveLength(mobile ? 2 : 1);
    expect(requests[0]).toMatchObject({ roundTrip: true, waypoints: [home, expect.any(Array), expect.any(Array)] });
  });
}

test('urban map pins respect the surface filter and never assume a home address', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openMenu(page);
  await page.getByTestId('urban-toggle').click();
  await page.locator('#urban-freeride').getByText('Asfalt', { exact: true }).click();
  await page.getByTestId('urban-overview').click();
  await expect(page.getByTestId('urban-pin')).toHaveCount(3);
  // Keyboard activation also works when the provider error covers the canvas.
  await page.locator('[data-testid="urban-pin"][title="Lesná"]').press('Enter');
  await page.getByTestId('cycle-detail-poi').getByRole('button', { name: /Do okruhu/ }).click();
  await expect(page.getByTestId('urban-hour')).toContainText('Lesná');
  await expect(page.getByTestId('urban-calculate')).toBeDisabled();
});
