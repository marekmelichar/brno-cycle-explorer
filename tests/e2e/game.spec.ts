import { test, expect } from '@playwright/test';
import { collectConsoleErrors, waitForMapReady } from './helpers';

const GPX = 'tests/fixtures/rullerovo-riviera.gpx';

test.describe('Game map', () => {
  test('game look, GPX ride discovers the network, level/badges/quest', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await waitForMapReady(page);

    await page.getByTestId('tab-game').click();
    await expect(page.getByTestId('game-panel')).toBeVisible();
    await expect(page.getByTestId('game-level')).toHaveText('Úroveň 1');
    await expect(page.getByTestId('game-hud')).toHaveCount(0); // only in game mode

    // turn game mode on: the basemap is restyled and the network starts in the "fog"
    await page.getByTestId('game-mode-toggle').click();
    await expect.poll(() => page.evaluate(() => (window as any).__bceMap.getContainer().dataset.game)).toBe('on');
    await waitForMapReady(page);
    const look = await page.evaluate(() => {
      const m = (window as any).__bceMap;
      const bg = m.getStyle().layers.find((l: any) => l.type === 'background');
      return {
        bg: m.getPaintProperty(bg.id, 'background-color'),
        glow: m.getLayoutProperty('bce-game-glow', 'visibility'),
        discovered: m.getContainer().dataset.discovered,
      };
    });
    expect(String(look.bg).toLowerCase()).toContain('#efe2bb');
    expect(look.glow).toBe('visible');
    expect(look.discovered).toBe('0');
    await expect(page.getByTestId('game-hud')).toBeVisible();

    // importing a GPX ride credits it automatically
    await page.getByTestId('tab-gpx').click();
    await page.getByTestId('gpx-input').setInputFiles(GPX);
    await expect(page.getByTestId('route-stats')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('tab-game').click();
    await expect(page.getByTestId('game-credit-route')).toBeDisabled(); // already counted
    await expect(page.getByTestId('game-rides')).toContainText('+');
    await expect(page.getByTestId('game-badge-first_path')).toHaveAttribute('data-earned', 'true');
    await expect.poll(() => page.evaluate(() => Number((window as any).__bceMap.getContainer().dataset.discovered))).toBeGreaterThan(0);
    const xp = Number((await page.getByTestId('game-xp').textContent())!.replace(/\D/g, ''));
    expect(xp).toBeGreaterThan(50);
    await expect(page.getByTestId('game-level')).not.toHaveText('Úroveň 1');

    // discovered stretches are drawn in colour, the rest in fog colour
    const colours = await page.evaluate(() => {
      const m = (window as any).__bceMap;
      const id = Object.keys(JSON.parse(localStorage.getItem('bce-game-v1')!).state.ridden)[0];
      return { found: m.getFeatureState({ source: 'bce-infra', id: Number(id) }).found };
    });
    expect(colours.found).toBe(true);

    // expedition: suggests an undiscovered path and selects it on the map
    await page.getByTestId('game-quest-find').click();
    await expect(page.getByTestId('game-quest-info')).toContainText('XP');
    await page.getByTestId('game-quest-show').click();
    await expect(page.getByTestId('feature-inspector')).toBeVisible();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'tests/screenshots/desktop-game.png' });

    // progress survives a reload; reset clears it
    await page.reload();
    await waitForMapReady(page);
    await page.getByTestId('tab-game').click();
    await expect(page.getByTestId('game-badge-first_path')).toHaveAttribute('data-earned', 'true');
    await page.getByTestId('game-reset').click();
    await page.getByTestId('game-reset-confirm').click();
    await expect(page.getByTestId('game-level')).toHaveText('Úroveň 1');
    await expect.poll(() => page.evaluate(() => (window as any).__bceMap.getContainer().dataset.discovered)).toBe('0');

    expect(errors, errors.join('\n')).toEqual([]);
  });
});
