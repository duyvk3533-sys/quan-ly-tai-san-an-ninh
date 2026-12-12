import { test, expect } from '@playwright/test';

test('Dashboard displays an actually empty isolated database without mock fallback', async ({ page, request }) => {
  // The Python harness cleared only its own disposable database before this phase.
  const response = await request.get('/api/assets');
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual([]);
  await page.goto('/');
  await expect(page.locator('.stat-card')).toHaveCount(4);
  await expect(page.locator('.stat-card strong')).toHaveText(['0', '0', '0', '0']);
  await expect(page.getByText('Chưa có tài sản.', { exact: true })).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});
