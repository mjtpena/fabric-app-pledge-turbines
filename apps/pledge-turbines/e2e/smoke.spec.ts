import { expect, test } from '@playwright/test';

import { assertNoHorizontalScroll, openApp, watchConsole } from '@x10/shared/e2e';

test('loads wind farm, signs a pledge in Hub, sees it listed, no console errors', async ({ page }) => {
  const consoleWatch = watchConsole(page);
  await openApp(page, '/?nowebgl=1', 'demo-sam');
  await expect(page.getByTestId('wind-farm-svg')).toBeVisible();
  await assertNoHorizontalScroll(page);

  await openApp(page, '/hub', 'demo-sam');
  await page.getByLabel('Pledge title').fill('Cycle to station daily');
  await page.getByRole('button', { name: 'Sign pledge' }).click();
  await expect(page.getByText('Cycle to station daily')).toBeVisible();
  await assertNoHorizontalScroll(page);
  consoleWatch.assertClean();
});
