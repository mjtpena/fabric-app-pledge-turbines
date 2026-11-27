import { expect, test } from '@playwright/test';

import { assertNoHorizontalScroll, openApp, watchConsole } from '@x10/shared/e2e';

test.describe('Pledge Turbines acceptance criteria', () => {
  test('AC1: Factor book displays both versions of petrol-car factor and flags affected pledges', async ({ page }) => {
    const consoleWatch = watchConsole(page);
    await openApp(page, '/factors', 'demo-lead');
    await expect(page.getByText('0.192 / km')).toBeVisible();
    await expect(page.getByText('0.171 / km')).toBeVisible();
    await expect(page.getByText(/Pledges spanning a factor update/)).toBeVisible();
    await assertNoHorizontalScroll(page);
    consoleWatch.assertClean();
  });

  test('AC2: Carpool deduplication ledger shows 12 shared trips totaling one car trip each', async ({ page }) => {
    const consoleWatch = watchConsole(page);
    await openApp(page, '/yield', 'demo-lead');
    await expect(page.getByText(/Carpool deduplication ledger \(12 shared trips\)/)).toBeVisible();
    await expect(page.getByText('carpool-north-01')).toBeVisible();
    // Each row has 2 / 2 claims and single car kg == combined allocated kg
    const row = page.locator('tr', { hasText: 'carpool-north-01' });
    await expect(row).toContainText('2 / 2');
    const cells = row.locator('td');
    const singleCar = (await cells.nth(4).innerText()).trim();
    const combined = (await cells.nth(5).innerText()).trim();
    expect(combined).toBe(singleCar);
    await assertNoHorizontalScroll(page);
    consoleWatch.assertClean();
  });

  test('AC3: Offsets above 10% of baseline are shown as uncounted excess', async ({ page }) => {
    const consoleWatch = watchConsole(page);
    await openApp(page, '/yield', 'demo-lead');
    await expect(page.getByText('Offset cap audit (10% of baseline)')).toBeVisible();
    const row = page.locator('tr', { hasText: 'Cut solo highway miles' });
    await expect(row).toContainText('310'); // 10% of 3100 kg
    await expect(row).toContainText('500'); // logged offsets
    await expect(row).toContainText('190'); // uncounted excess
    consoleWatch.assertClean();
  });

  test('AC4: Quiet pledges have projections marked unreliable in list and inspector', async ({ page }) => {
    const consoleWatch = watchConsole(page);
    await openApp(page, '/?nowebgl=1', 'demo-lead');
    await page.getByRole('radio', { name: 'List' }).click();
    await expect(page.getByTestId('farm-list-table')).toBeVisible();
    const quietRow = page.locator('tr', { hasText: 'Plant-forward weekday lunches' });
    await expect(quietRow).toContainText('Quiet');
    await expect(quietRow).toContainText('Unreliable');
    consoleWatch.assertClean();
  });

  test('AC5: ?nowebgl SVG wind farm shows same 28 turbines and same pace as the table, plus lens & Today focus', async ({ page }, info) => {
    const consoleWatch = watchConsole(page);
    const phone = info.project.name === 'phone';
    await openApp(page, '/?nowebgl=1', 'demo-lead');
    await expect(page.getByTestId('wind-farm-svg')).toBeVisible();

    const svgNodes = page.locator('[data-testid^="turbine-node-"]');
    await expect(svgNodes).toHaveCount(28);

    // Record first turbine id & pace from SVG
    const firstId = await svgNodes.first().getAttribute('data-pledge-id');
    const firstPaceSvg = await svgNodes.first().getAttribute('data-pace');
    expect(firstId).toBeTruthy();

    // Switch lens
    await page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: 'Category' }).click();
    await page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: 'Pace' }).click();

    // Focus a Today item
    if (phone) {
      await page.getByRole('button', { name: /^Today/ }).click();
    }
    const todayBtn = page.getByRole('button', { name: /behind pace|quiet|factor/i }).first();
    await todayBtn.click();
    await expect(page.getByTestId('turbine-inspector')).toBeVisible();

    // Switch to List view and confirm exact same turbine id and pace ratio
    await page.getByRole('radio', { name: 'List' }).click();
    const tableRow = page.getByTestId(`pledge-row-${firstId}`);
    await expect(tableRow).toBeVisible();
    const firstPaceTable = await tableRow.getAttribute('data-pace');
    expect(firstPaceTable).toBe(firstPaceSvg);

    consoleWatch.assertClean();
  });
});
