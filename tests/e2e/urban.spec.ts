import { test, expect } from '@playwright/test';
import { openMenu } from './helpers';

for (const mobile of [false, true]) {
  test('Urban Freeride: filter, inspect, sort nearby stairs ' + (mobile ? 'mobile' : 'desktop'), async ({ page }) => {
    if (mobile) await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await openMenu(page);
    await page.getByTestId('urban-toggle').click();
    const guide = page.locator('#urban-freeride');
    await guide.getByText('Asfalt', { exact: true }).click();
    await expect(guide.getByRole('button', { name: 'Na mapě', exact: true })).toHaveCount(3);
    await guide.getByText('Beton', { exact: true }).click();
    await expect(guide.getByText(/Vinohrady/)).toHaveCount(0);
    await guide.getByRole('button', { name: 'Na mapě', exact: true }).first().click();
    await expect(page.getByTestId('spot-go')).toBeVisible();
    await expect(page.getByTestId('cycle-detail-poi')).toContainText('49.167537');
    await page.getByTestId('nearby-stairs').click();
    await expect(page.getByTestId('stairs-panel')).toContainText('Bohunice');
    await expect(page.getByTestId('stairs-sort-distance')).toHaveAttribute('aria-pressed', 'true');
  });
}

for (const mobile of [false, true]) {
  test('Urban Freeride: route to a spot from a typed address ' + (mobile ? 'mobile' : 'desktop'), async ({ page }) => {
    if (mobile) await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/api/geocode?**', (r) => r.fulfill({ json: { results: [{ id: 'a1', label: 'Česká 5, Brno, Česko', lat: 49.1966, lon: 16.6069 }] } }));
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await openMenu(page);
    await page.getByTestId('urban-toggle').click();
    const guide = page.locator('#urban-freeride');
    await guide.getByText('Asfalt', { exact: true }).click();
    await guide.getByRole('button', { name: 'Na mapě', exact: true }).first().click();
    await page.getByTestId('spot-go-from').click();
    await page.getByLabel('Odkud: adresa nebo místo').fill('Česká 5');
    await expect(page.getByRole('option', { name: /Česká 5/ })).toBeVisible();
    await page.screenshot({ path: `tests/screenshots/${mobile ? 'mobile' : 'desktop'}-spot-from.png` });
    const request = page.waitForRequest((r) => r.url().endsWith('/api/route') && r.method() === 'POST');
    await page.getByRole('option', { name: /Česká 5/ }).click();
    const { waypoints } = (await request).postDataJSON();
    expect(waypoints).toHaveLength(2);
    expect(waypoints[0]).toEqual([16.6069, 49.1966]);
    await expect(page.getByTestId('planner-panel')).toBeVisible();
    await page.getByTestId('plan-edit').click();
    await expect(page.getByTestId('waypoint-list').getByRole('textbox').first()).toHaveValue('Česká 5, Brno');
  });
}
