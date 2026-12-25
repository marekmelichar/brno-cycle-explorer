import { expect, test } from '@playwright/test';
import { collectConsoleErrors, waitForMapReady } from './helpers';

// two hand-made variants, so the test needs no router
const line = (off: number) => Array.from({ length: 41 }, (_, i) => [16.6 + i * 0.0005 + off * Math.sin((i / 40) * Math.PI), 49.19 + i * 0.0003]);
const cand = (id: string, off: number, distance: number) => ({ id, variant: id, variantCode: 'brouter.trekking', alternative: off ? 1 : 0, coordinates: line(off), elevation: null, elevationInterval: null, distance, duration: 600, provider: 'brouter' });
const ROUTE = { provider: 'brouter', attribution: '', warnings: [], candidates: [cand('b0-0', 0, 2100), cand('b0-1', 0.004, 2900)] };

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test('send to phone: the QR code opens the same variant', async ({ page, context }) => {
  const errors = collectConsoleErrors(page);
  await context.route('**/api/route', (r) => r.fulfill({ json: ROUTE }));
  await page.goto('/?wp=16.6,49.19;16.62,49.202&n=Domů|Práce');
  await waitForMapReady(page);
  // the one that is not picked by itself
  const other = page.locator('[data-testid="candidate"][aria-pressed="false"]').first();
  const label = await other.getByTestId('candidate-km').innerText();
  await other.click();
  await page.getByTestId('planner-trip').click();
  await page.getByTestId('send-to-phone').click();
  await expect(page.getByTestId('phone-qr')).toBeVisible();
  await page.screenshot({ path: 'tests/screenshots/send-to-phone.png' });
  await page.getByTestId('phone-copy').click();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'zkopírován' })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await page.getByTestId('phone-close').click();
  await expect(page.getByTestId('phone-dialog')).toHaveCount(0);

  const phone = await context.newPage();
  await phone.goto(link);
  await expect(phone.locator('[data-testid="candidate"][aria-pressed="true"]').getByTestId('candidate-km')).toHaveText(label);
  expect(errors, errors.join('\n')).toEqual([]);
});
