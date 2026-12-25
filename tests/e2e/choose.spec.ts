import { expect, test, type Page } from '@playwright/test';
import { collectConsoleErrors, waitForMapReady } from './helpers';

// two hand-made variants with OSM tags, so the test needs no router
const line = (off: number) => Array.from({ length: 41 }, (_, i) => [16.6 + i * 0.0005 + off * Math.sin((i / 40) * Math.PI), 49.19 + i * 0.0003]);
const cand = (id: string, off: number, distance: number, highway: string) => ({
  id, variant: id, variantCode: 'brouter.trekking', alternative: off ? 1 : 0, coordinates: line(off), elevation: null, elevationInterval: null, distance, duration: 600, provider: 'brouter',
  osm: [{ from: 0, to: distance / 2, tags: { highway } }, { from: distance / 2, to: distance, tags: { highway: 'residential' } }],
});
const ROUTE = { provider: 'brouter', attribution: '', warnings: [], candidates: [cand('b0-0', 0, 2000, 'cycleway'), cand('b0-1', 0.006, 2700, 'secondary')] };

async function openPlan(page: Page) {
  await page.route('**/api/route', (r) => r.fulfill({ json: ROUTE }));
  await page.goto('/?wp=16.6,49.19;16.62,49.202&n=Domů|Práce');
  await waitForMapReady(page);
  await expect(page.getByTestId('variant-pin')).toHaveCount(2, { timeout: 30_000 });
}

test('variants: what the way is like, how they differ, choosing on the map', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await openPlan(page);
  await expect(page.getByTestId('exposure-bar')).toHaveCount(2); // each variant has its bar, the chosen one also the numbers
  await expect(page.getByTestId('candidate-car-free')).toHaveCount(1);
  await expect(page.getByTestId('candidate-car-free')).toContainText('% mimo auta');
  await expect(page.getByTestId('candidate-difference')).toHaveCount(1); // only the one that is not chosen
  await expect(page.getByTestId('exposure-key')).toContainText('Klidná ulice');
  const [a, b] = await page.getByTestId('variant-pin').evaluateAll((pins) => pins.map((p) => p.getBoundingClientRect().toJSON()));
  expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, 'the times do not cover each other').toBe(true);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'tests/screenshots/choose-variants.png' });

  const chosen = page.locator('[data-testid="candidate"][aria-pressed="true"]').getByTestId('candidate-km');
  const before = await chosen.innerText();
  await page.locator('[data-testid="variant-pin"][aria-pressed="false"]').click();
  await expect(chosen).not.toHaveText(before);
  await expect(page.locator('[data-testid="variant-pin"][aria-pressed="true"]')).toHaveCount(1);
  // the line of the other variant works as well
  const at = await page.evaluate(async () => {
    const m = (window as any).__bceMap;
    const f = (await m.getSource('bce-candidates').getData()).features[0].geometry.coordinates;
    const r = m.getContainer().getBoundingClientRect();
    const p = m.project(f[8]);
    return { x: r.x + p.x, y: r.y + p.y };
  });
  await page.mouse.click(at.x, at.y);
  await expect(chosen).toHaveText(before);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('the route screen shows the whole route above the profile', async ({ page }) => {
  await openPlan(page);
  await page.getByTestId('planner-trip').click();
  await expect(page.getByTestId('trip-panel')).toBeVisible();
  const outside = () =>
    page.evaluate(() => {
      const box = document.querySelector('[data-testid="map-container"]')!.getBoundingClientRect();
      return [...document.querySelectorAll('.bce-waypoint')].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.top < box.top || r.bottom > box.bottom || r.left < box.left || r.right > box.right;
      }).length;
    });
  await page.waitForTimeout(1500);
  await expect.poll(outside).toBe(0);
});
