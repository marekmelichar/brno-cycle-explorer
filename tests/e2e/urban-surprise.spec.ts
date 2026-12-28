import { test, expect } from '@playwright/test';
import { openMenu, startWith } from './helpers';

test('mobile surprise verifies every leg, including the return', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const home = [16.64,49.215];
  await startWith(page, { places: [{ id: 'home', kind: 'home', name: null, position: home }] });
  await page.route('**/api/weather?*', route => route.fulfill({ json: { hours: [], days: [], attribution: 'test' } }));
  let valid = false;
  const requests: string[] = [];
  await page.route('**/api/route', async route => {
    const body = route.request().postDataJSON();
    requests.push(body.engine);
    expect(body.strictPaved).toBe(true);
    expect(body.roundTrip).toBe(true);
    expect(body.waypoints[0]).toEqual(home);
    await route.fulfill({ json: { provider: 'brouter', warnings: [], attribution: '', candidates: [{
      id: 'b0-0', variant: 'test', distance: 4000, duration: 720, provider: 'brouter',
      coordinates: [...body.waypoints, home], elevation: null, elevationInterval: null,
      osm: [{ from: 0, to: 2000, tags: {surface:'concrete'} }, {from:2000,to:4000,tags:valid ? {surface:'cobblestone'} : {}}],
    }] } });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openMenu(page);
  await page.getByTestId('urban-toggle').click();
  const panel = page.getByTestId('urban-hour');
  await panel.getByText('30 min', { exact: true }).click();
  await panel.getByText('Pouze pevný povrch při přesunech').click();
  await page.getByTestId('urban-surprise').click();
  await expect(panel).toContainText('nepodařilo ověřit pevný povrch');
  await expect(page.getByTestId('urban-open')).toHaveCount(0);
  valid = true;
  await page.getByTestId('urban-surprise').click();
  await expect(page.getByTestId('urban-preview')).toContainText('podle OSM');
  await page.getByTestId('urban-open').click();
  await expect(page.getByTestId('urban-schedule')).toContainText('30 min');
  expect(requests).toEqual(['brouter','brouter']);
});

test('local spot photo and personal marks survive reload', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openMenu(page);
  await page.getByTestId('urban-toggle').click();
  const guide = page.locator('#urban-freeride');
  await guide.getByText('Přidat vlastní spot').click();
  await guide.getByLabel('Název spotu').fill('Test Brno');
  await guide.getByText('Použít střed mapy').click();
  await guide.locator('input[type=file]').setInputFiles({
    name: 'sample.png', mimeType:'image/png', buffer: await page.screenshot({clip:{x:0,y:0,width:40,height:40}}),
  });
  await expect(guide.getByAltText('Test Brno')).toBeVisible();
  await guide.getByText('Uložit spot').click();
  await guide.getByText('Oblíbené',{exact:true}).first().click();
  await guide.getByText('Projeté',{exact:true}).first().click();
  await page.reload({waitUntil:'domcontentloaded'});
  await openMenu(page);
  await page.getByTestId('urban-toggle').click();
  await expect(guide.getByAltText('Test Brno')).toBeVisible();
  await expect(guide.getByRole('button',{name:'Projeté'}).first()).toHaveAttribute('aria-pressed','true');
  await expect(guide.getByRole('button',{name:'Oblíbené'}).first()).toHaveAttribute('aria-pressed','true');
});
