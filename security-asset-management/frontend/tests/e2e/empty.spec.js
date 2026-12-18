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

test('Reports show zero snapshot and maintenance counts for an actually empty database', async ({ page, request }) => {
  const assets = await request.get('/api/assets');
  const maintenances = await request.get('/api/maintenances');
  expect(assets.status()).toBe(200);
  expect(maintenances.status()).toBe(200);
  expect(await assets.json()).toEqual([]);
  expect(await maintenances.json()).toEqual([]);
  await page.goto('/reports');
  await expect(page.getByRole('region', { name: 'Tổng hợp tài sản', exact: true }).locator('.stat-card strong'))
    .toHaveText(['0', '0', '0', '0']);
  const maintenance = page.getByRole('region', { name: 'Thống kê phiếu bảo trì', exact: true });
  await expect(maintenance.locator('.report-maintenance-card strong')).toHaveText(['0', '0', '0']);
  await expect(maintenance.locator('.panel-header strong')).toHaveText('0');
  await expect(page.getByText('Không có tài sản phù hợp bộ lọc.', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  const rows = page.getByRole('region', { name: 'Thống kê tài sản theo danh mục', exact: true }).locator('tbody tr');
  const categories = await (await request.get('/api/categories')).json();
  await expect(rows).toHaveCount(categories.length);
  for (let index = 0; index < categories.length; index += 1) {
    await expect(rows.nth(index).getByRole('cell').filter({ hasText: /^0$/ })).toHaveCount(4);
  }
});
