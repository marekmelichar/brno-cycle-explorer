import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { collectConsoleErrors, openTool, waitForMapReady } from './helpers';

const KEY = 'bce-settings-v1';

test('Backup: places, routes and settings go to a file and come back in another browser', async ({ page, browser }) => {
  const errors = collectConsoleErrors(page);
  // no share sheet in the test: the file is downloaded on every device
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  await page.addInitScript(
    ([key]) => {
      if (localStorage.getItem(key)) return;
      const lines = [[[16.6, 49.2], [16.61, 49.21]]];
      const state = {
        night: false,
        places: [{ id: 'home', kind: 'home', name: null, position: [16.6, 49.2] }, { id: 'p1', kind: 'other', name: 'Hospoda', position: [16.61, 49.21] }],
        savedRoutes: [{ id: 'r1', name: 'Okruh k přehradě', savedAt: '2026-12-01T10:00:00.000Z', kind: 'manual', lines, waypoints: [], distance: 1300 }],
      };
      localStorage.setItem(key, JSON.stringify({ state, version: 9 }));
    },
    [KEY],
  );
  await page.goto('/');
  await waitForMapReady(page);
  await openTool(page, 'settings');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('backup-save').click()]);
  expect(download.suggestedFilename()).toMatch(/^cyklo-zaloha-\d{4}-\d\d-\d\d\.json$/);
  const buffer = await readFile(await download.path());
  expect(errors).toEqual([]);

  const other = await browser.newContext({ locale: 'cs-CZ', baseURL: new URL(page.url()).origin });
  const phone = await other.newPage();
  await phone.goto('/');
  await waitForMapReady(phone);
  await openTool(phone, 'settings');

  // some other file is refused and nothing opens
  await phone.getByTestId('backup-file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(phone.getByText('Tohle není záloha z téhle aplikace.')).toBeVisible();
  await expect(phone.getByTestId('restore-dialog')).toHaveCount(0);

  await phone.getByTestId('backup-file').setInputFiles({ name: 'zaloha.json', mimeType: 'application/json', buffer });
  const dialog = phone.getByTestId('restore-dialog');
  await expect(dialog).toContainText('Hospoda');
  await expect(dialog).toContainText('Okruh k přehradě');
  await phone.screenshot({ path: `tests/screenshots/backup-${test.info().project.name}.png` });
  await phone.getByTestId('restore-confirm').click();
  await expect(dialog).toHaveCount(0);
  await phone.reload();
  const state = await phone.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state, KEY);
  expect(state.night).toBe(false);
  expect(state.places.map((p: { id: string }) => p.id)).toEqual(expect.arrayContaining(['home', 'work', 'wall', 'p1']));
  expect(state.savedRoutes).toHaveLength(1);

  // deleting asks first
  const saved = () => phone.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state.savedRoutes.length, KEY);
  await openTool(phone, 'settings');
  await phone.getByTestId('clear-data').click();
  await phone.getByTestId('clear-dialog').getByRole('button', { name: 'Zrušit' }).click();
  await expect(phone.getByTestId('clear-dialog')).toHaveCount(0);
  expect(await saved()).toBe(1);
  await phone.getByTestId('clear-data').click();
  await phone.getByTestId('clear-confirm').click();
  await expect.poll(saved).toBe(0);
  await other.close();
});
