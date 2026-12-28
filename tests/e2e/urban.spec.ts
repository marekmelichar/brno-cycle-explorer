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
