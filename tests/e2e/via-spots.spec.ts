import { test, expect } from '@playwright/test';

const start = [16.6428, 49.2104];
const plan = `/?wp=${start.join()}&n=Start&loop=1&km=25`;

for (const mobile of [false, true]) {
  test('a loop keeps its length and goes through chosen pump tracks ' + (mobile ? 'mobile' : 'desktop'), async ({ page }) => {
    if (mobile) await page.setViewportSize({ width: 390, height: 844 });
    const requests: any[] = [];
    await page.route('**/api/route', async (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      await route.fulfill({ json: { provider: 'fixture', attribution: '', warnings: [], candidates: [{
        id: 'loop-n', variant: 'n', variantCode: 'loop.n', targetDistance: 25000, coordinates: [start, ...(body.via ?? [[16.65, 49.23]]), start],
        distance: body.via?.length > 1 ? 31000 : 25000, duration: 5000, elevation: null, elevationInterval: null, provider: 'fixture',
      }] } });
    });
    await page.goto(plan, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0].via).toBeUndefined();
    if (mobile) await page.getByTestId('planner-status').click(); // a shared plan opens with the sheet down
    await page.getByTestId('plan-edit').click();
    await page.getByTestId('via-toggle').click();
    await page.getByTestId('via-type-pumptrack').click();
    const rows = page.getByTestId('via-spot');
    await expect(rows).toHaveCount(5);
    await expect(rows.first()).toContainText('od startu');
    await rows.filter({ hasText: 'Lesná' }).getByRole('checkbox').check();
    await expect.poll(() => requests.at(-1).via).toEqual([[16.627121, 49.226329]]);
    expect(requests.at(-1)).toMatchObject({ roundTrip: true, targetDistance: 25000, waypoints: [start] });
    await expect(page.getByTestId('waypoint-list')).not.toContainText('Cíl');
    await page.getByTestId('via-spots').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `tests/screenshots/via-spots-${mobile ? 'mobile' : 'desktop'}.png` });
    // the pin on the map does the same; two spots do not fit in the length
    await page.locator('[data-testid="via-pin"][title="Vinohrady"]').press('Enter');
    await expect.poll(() => requests.at(-1).via?.length).toBe(2);
    await expect(page.getByText('okruh je delší.', { exact: false })).toBeVisible();
    await rows.filter({ hasText: 'Lesná' }).getByRole('checkbox').uncheck();
    await expect.poll(() => requests.at(-1).via).toEqual([[16.663571, 49.202789]]);
  });
}
