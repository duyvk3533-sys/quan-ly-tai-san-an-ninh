import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';

const unique = (prefix) => prefix + '-' + randomUUID().slice(0, 8);
const rowFor = (page, code) => page.locator('tbody tr').filter({ hasText: code });
const apiPath = (response) => new URL(response.url()).pathname;
async function json(response, status = 200) {
  expect(response.status(), await response.text()).toBe(status);
  return response.json();
}
async function category(request) {
  const code = unique('E2E-CAT');
  return json(await request.post('/api/categories', {
    data: { code, name: code, description: 'Danh mục kiểm thử riêng', maintenance_interval_days: 90 },
  }), 201);
}
async function asset(request, values = {}) {
  const categories = await json(await request.get('/api/categories'));
  return json(await request.post('/api/assets', { data: {
    asset_code: unique('E2E-ASSET'), name: 'Thiết bị kiểm thử',
    category_id: categories.find((item) => item.code === 'CAM').id,
    status: 'active', ...values,
  } }), 201);
}
async function saveAsset(page) {
  const response = page.waitForResponse((r) => apiPath(r).startsWith('/api/assets') && ['POST', 'PUT'].includes(r.request().method()));
  await page.getByRole('dialog').getByRole('button', { name: 'Lưu tài sản', exact: true }).click();
  return response;
}

test('Dashboard shows totals calculated from the real asset API', async ({ page, request }) => {
  const assets = await json(await request.get('/api/assets'));
  await page.goto('/');
  for (const [label, value] of [
    ['Tổng tài sản', assets.length],
    ['Đang hoạt động', assets.filter((item) => item.status === 'active').length],
    ['Bảo trì', assets.filter((item) => item.status === 'maintenance').length],
    ['Hỏng', assets.filter((item) => item.status === 'broken').length],
  ]) {
    await expect(page.locator('.stat-card').filter({ has: page.locator('span', { hasText: label }) }).locator('strong')).toHaveText(String(value));
  }
  await expect(page.locator('tbody tr')).toHaveCount(Math.min(10, assets.length));
});

test('Category create, update, duplicate rejection and delete persist through reload', async ({ page, request }) => {
  const code = unique('E2E-CAT-UI');
  await page.goto('/categories');
  await page.getByRole('button', { name: '+ Thêm danh mục', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Mã danh mục', { exact: true }).fill(code);
  await dialog.getByLabel('Tên danh mục', { exact: true }).fill('Nhóm ' + code);
  await dialog.getByLabel('Chu kỳ bảo trì (ngày)', { exact: true }).fill('45');
  await dialog.getByLabel('Mô tả', { exact: true }).fill('Thiết bị an ninh E2E');
  await dialog.getByRole('button', { name: 'Lưu danh mục', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(rowFor(page, code)).toContainText('45 ngày');
  await rowFor(page, code).getByRole('button', { name: 'Sửa', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên danh mục', { exact: true }).fill('Đã sửa ' + code);
  await dialog.getByRole('button', { name: 'Lưu danh mục', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(rowFor(page, code)).toContainText('Đã sửa ' + code);
  await page.getByRole('button', { name: '+ Thêm danh mục', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Mã danh mục', { exact: true }).fill(code.toLowerCase());
  await dialog.getByLabel('Tên danh mục', { exact: true }).fill(unique('Khác'));
  const duplicate = page.waitForResponse((r) => apiPath(r) === '/api/categories' && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Lưu danh mục', exact: true }).click();
  expect((await duplicate).status()).toBe(409);
  await expect(dialog.getByRole('alert')).toContainText('đã tồn tại');
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
  page.once('dialog', (message) => message.accept());
  await rowFor(page, code).getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(rowFor(page, code)).toHaveCount(0);
  await page.reload();
  await expect(rowFor(page, code)).toHaveCount(0);
  const categories = await json(await request.get('/api/categories'));
  expect(categories.some((item) => item.code === code)).toBe(false);
});

test('Asset UI validates dates, creates real data, rejects duplicate code and reloads it', async ({ page, request }) => {
  const cat = await category(request);
  const code = unique('E2E-CREATE');
  await page.goto('/assets');
  await page.getByRole('button', { name: '+ Thêm tài sản', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Mã tài sản', { exact: true }).fill(code);
  await dialog.getByLabel('Tên thiết bị', { exact: true }).fill('Camera tích hợp E2E');
  await dialog.getByRole('combobox', { name: 'Danh mục', exact: true }).selectOption(String(cat.id));
  await dialog.getByLabel('Vị trí', { exact: true }).fill('Phòng kiểm thử');
  await dialog.getByLabel('Số serial', { exact: true }).fill('SERIAL-E2E');
  await dialog.getByLabel('Hãng sản xuất', { exact: true }).fill('Hãng mẫu');
  await dialog.getByLabel('Model', { exact: true }).fill('CAM-E2E');
  await dialog.getByLabel('Nhà cung cấp', { exact: true }).fill('Nhà cung cấp mẫu');
  await dialog.getByLabel('Giá mua (VND)', { exact: true }).fill('2500000.25');
  await dialog.getByLabel('Ngày mua', { exact: true }).fill('2026-12-01');
  await dialog.getByLabel('Ngày hết bảo hành', { exact: true }).fill('2026-11-30');
  await dialog.getByRole('button', { name: 'Lưu tài sản', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('không được trước ngày mua');
  await dialog.getByLabel('Ngày hết bảo hành', { exact: true }).fill('2027-12-01');
  const created = await json(await saveAsset(page), 201);
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(rowFor(page, code)).toContainText('Camera tích hợp E2E');
  await expect(page.getByRole('region', { name: 'Chi tiết tài sản' })).toContainText('SERIAL-E2E');
  await page.screenshot({ path: 'test-results/e2e/assets-healthy.png', fullPage: true });
  const stored = await json(await request.get('/api/assets/' + created.id));
  expect(stored).toMatchObject({ asset_code: code, category_id: cat.id, purchase_price: 2500000.25, warranty_expiry_date: '2027-12-01' });
  await page.getByRole('button', { name: '+ Thêm tài sản', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Mã tài sản', { exact: true }).fill(code.toLowerCase());
  await dialog.getByLabel('Tên thiết bị', { exact: true }).fill('Không được ghi thêm');
  expect((await saveAsset(page)).status()).toBe(409);
  await expect(dialog.getByRole('alert')).toContainText('đã tồn tại');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
  expect((await json(await request.get('/api/assets'))).filter((item) => item.asset_code === code)).toHaveLength(1);
});

test('Editing an asset preserves existing optional fields and assigned user', async ({ page, request }) => {
  const seed = await json(await request.get('/api/scan', { params: { assetCode: 'CAM-001' } }));
  const original = await asset(request, {
    name: 'Tài sản cần giữ dữ liệu', assigned_user_id: seed.assigned_user_id,
    manufacturer: 'Hãng giữ nguyên', model: 'MODEL-KEEP', supplier: 'Nhà cung cấp giữ nguyên',
    purchase_price: 1234567.89, purchase_date: '2026-01-01', warranty: '24 tháng',
    warranty_expiry_date: '2028-01-01', serial: 'SERIAL-KEEP', description: 'Mô tả giữ nguyên', location: 'Kho thử',
  });
  await page.goto('/assets?asset_id=' + original.id);
  await expect(rowFor(page, original.asset_code)).toBeVisible();
  await rowFor(page, original.asset_code).getByRole('button', { name: 'Sửa', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên thiết bị', { exact: true }).fill('Tên đã cập nhật');
  await dialog.getByRole('combobox', { name: 'Trạng thái', exact: true }).selectOption('broken');
  expect((await saveAsset(page)).status()).toBe(200);
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(rowFor(page, original.asset_code)).toContainText('Tên đã cập nhật');
  const updated = await json(await request.get('/api/assets/' + original.id));
  for (const key of ['assigned_user_id', 'manufacturer', 'model', 'supplier', 'purchase_price', 'purchase_date', 'warranty', 'warranty_expiry_date', 'serial', 'description', 'location']) {
    expect(updated[key], key).toEqual(original[key]);
  }
  expect(updated.status).toBe('broken');
});

test('Asset category and status filters use backend AND semantics', async ({ page, request }) => {
  const first = await category(request);
  const second = await category(request);
  const wanted = await asset(request, { category_id: first.id, status: 'broken' });
  const sameCategory = await asset(request, { category_id: first.id, status: 'active' });
  const otherCategory = await asset(request, { category_id: second.id, status: 'broken' });
  await page.goto('/assets');
  await page.getByRole('combobox', { name: 'Lọc danh mục', exact: true }).selectOption(String(first.id));
  await expect(rowFor(page, wanted.asset_code)).toBeVisible();
  await expect(rowFor(page, sameCategory.asset_code)).toBeVisible();
  const response = page.waitForResponse((r) => {
    const url = new URL(r.url());
    return url.pathname === '/api/assets' && url.searchParams.get('category_id') === String(first.id) && url.searchParams.get('status') === 'broken';
  });
  await page.getByRole('combobox', { name: 'Lọc trạng thái', exact: true }).selectOption('broken');
  expect((await response).status()).toBe(200);
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(rowFor(page, wanted.asset_code)).toBeVisible();
  await expect(rowFor(page, otherCategory.asset_code)).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Lọc trạng thái', exact: true }).selectOption('maintenance');
  await expect(page.getByText('Không có tài sản phù hợp.', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Lọc danh mục', exact: true }).selectOption('');
  await page.getByRole('combobox', { name: 'Lọc trạng thái', exact: true }).selectOption('');
  await page.getByLabel('Tìm tài sản', { exact: true }).fill(wanted.asset_code);
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(rowFor(page, wanted.asset_code)).toBeVisible();
});

test('Real QR image upload resolves Unicode code, follows edits and stops resolving after delete', async ({ page, request }) => {
  const originalCode = 'QR/Thiết bị ?&%#-' + randomUUID().slice(0, 8);
  const item = await asset(request, { asset_code: originalCode, name: 'QR thật E2E', location: 'Kho QR' });
  const png = await request.get('/api/assets/' + item.id + '/qr');
  expect(png.status()).toBe(200);
  expect(png.headers()['content-type']).toContain('image/png');
  await page.goto('/scan');
  // The arbitrary filename proves the scanner uses image pixels, not a filename convention.
  await page.getByLabel('Ảnh QR', { exact: true }).setInputFiles({ name: 'unrelated-picture.png', mimeType: 'image/png', buffer: await png.body() });
  const result = page.getByRole('region', { name: 'Kết quả tra cứu' });
  await expect(result).toContainText(originalCode);
  await expect(result).toContainText('Kho QR');
  await page.getByLabel('Mã tài sản', { exact: true }).fill(unique('UNKNOWN'));
  await page.getByRole('button', { name: 'Tra cứu', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(result).toHaveCount(0);
  await page.getByLabel('Mã tài sản', { exact: true }).fill(originalCode);
  await page.getByRole('button', { name: 'Tra cứu', exact: true }).click();
  await expect(result).toContainText(originalCode);
  await result.getByRole('link', { name: 'Xem chi tiết tài sản', exact: true }).click();
  await page.getByRole('button', { name: 'Sửa thông tin', exact: true }).click();
  const newCode = unique('QR-RENAMED');
  await page.getByRole('dialog').getByLabel('Mã tài sản', { exact: true }).fill(newCode);
  expect((await saveAsset(page)).status()).toBe(200);
  await expect(page.getByRole('dialog')).toBeHidden();
  expect((await request.get('/api/scan', { params: { assetCode: originalCode } })).status()).toBe(404);
  const newImage = await request.get('/api/assets/' + item.id + '/qr');
  await page.goto('/scan');
  await page.getByLabel('Ảnh QR', { exact: true }).setInputFiles({ name: 'same-asset-new-pixels.png', mimeType: 'image/png', buffer: await newImage.body() });
  await expect(result).toContainText(newCode);
  await result.getByRole('link', { name: 'Xem chi tiết tài sản', exact: true }).click();
  page.once('dialog', (dialog) => dialog.accept());
  const deleted = page.waitForResponse((r) => apiPath(r) === '/api/assets/' + item.id && r.request().method() === 'DELETE');
  await rowFor(page, newCode).getByRole('button', { name: 'Xóa', exact: true }).click();
  expect((await deleted).status()).toBe(204);
  await expect(rowFor(page, newCode)).toHaveCount(0);
  expect((await request.get('/api/assets/' + item.id + '/qr')).status()).toBe(404);
  await page.goto('/scan?assetCode=' + encodeURIComponent(newCode));
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(result).toHaveCount(0);
});

test('An image without QR produces an error even when its filename matches a seeded code', async ({ page }) => {
  await page.goto('/scan');
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 320;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff'; context.fillRect(0, 0, 320, 320);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('Ảnh QR', { exact: true }).setInputFiles({ name: 'CAM-001.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') });
  await expect(page.getByRole('alert')).toContainText('Không đọc được mã QR');
  await expect(page.getByRole('region', { name: 'Kết quả tra cứu' })).toHaveCount(0);
  await expect(page.getByText('Chưa có lượt tra cứu thành công.', { exact: true })).toBeVisible();
});

test('Maintenance creation, completion date, details and AND filters persist in MySQL', async ({ page, request }) => {
  const item = await asset(request, { name: 'Thiết bị tạo bảo trì', status: 'active' });
  const code = unique('E2E-MNT');
  const pendingCode = unique('E2E-PENDING');
  await json(await request.post('/api/maintenances', { data: {
    maintenance_code: pendingCode, asset_id: item.id, title: 'Phiếu chờ đối chiếu bộ lọc', scheduled_date: '2026-12-15',
  } }), 201);
  await page.goto('/maintenance');
  await page.getByRole('button', { name: '+ Tạo lịch', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Mã phiếu', { exact: true }).fill(code);
  await dialog.getByLabel('Tiêu đề', { exact: true }).fill('Kiểm tra QR và đường truyền');
  await dialog.getByRole('combobox', { name: 'Tài sản', exact: true }).selectOption(String(item.id));
  await dialog.getByRole('combobox', { name: 'Loại bảo trì', exact: true }).selectOption('inspection');
  await dialog.getByLabel('Ngày dự kiến', { exact: true }).fill('2026-12-15');
  await dialog.getByRole('combobox', { name: 'Trạng thái', exact: true }).selectOption('done');
  const completion = dialog.getByLabel('Ngày hoàn thành', { exact: true });
  await expect(completion).toBeVisible();
  expect(await completion.evaluate((input) => input.validity.valueMissing)).toBe(true);
  await completion.fill('2026-12-14');
  await dialog.getByLabel('Chi phí (VND)', { exact: true }).fill('1234567.89');
  await dialog.getByLabel('Đơn vị thực hiện', { exact: true }).fill('Đội kiểm thử');
  await dialog.getByLabel('Ghi chú', { exact: true }).fill('Ghi chú lưu thật');
  await dialog.getByLabel('Kết quả', { exact: true }).fill('Hoạt động ổn định');
  const createdResponse = page.waitForResponse((r) => apiPath(r) === '/api/maintenances' && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Tạo phiếu', exact: true }).click();
  const created = await json(await createdResponse, 201);
  await expect(dialog).toBeHidden();
  const detail = page.getByRole('region', { name: 'Chi tiết phiếu bảo trì' });
  await expect(detail).toContainText(code);
  await expect(detail).toContainText('Chưa phân công');
  await expect(detail).toContainText('2026-12-14');
  await expect(detail).toContainText('Ghi chú lưu thật');
  await expect(detail).toContainText('1.234.567,89');
  await page.screenshot({ path: 'test-results/e2e/maintenance-healthy.png', fullPage: true });
  await page.getByRole('combobox', { name: 'Tài sản', exact: true }).selectOption(String(item.id));
  await page.getByRole('combobox', { name: 'Trạng thái phiếu', exact: true }).selectOption('done');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(rowFor(page, code)).toBeVisible();
  await expect(rowFor(page, pendingCode)).toHaveCount(0);
  await page.reload();
  await expect(rowFor(page, code)).toBeVisible();
  await page.getByRole('button', { name: 'Xem phiếu ' + code, exact: true }).click();
  await expect(detail).toContainText('Hoạt động ổn định');
  await page.screenshot({ path: 'test-results/e2e/maintenance-healthy.png', fullPage: true });
  const stored = await json(await request.get('/api/maintenances/' + created.id));
  expect(stored).toMatchObject({ technician_id: null, status: 'done', completed_date: '2026-12-14', cost: 1234567.89 });
  expect((await json(await request.get('/api/assets/' + item.id))).status).toBe('active');
  await page.getByRole('button', { name: '+ Tạo lịch', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Mã phiếu', { exact: true }).fill(code.toLowerCase());
  await dialog.getByLabel('Tiêu đề', { exact: true }).fill('Phiếu không được tạo trùng');
  await dialog.getByRole('combobox', { name: 'Tài sản', exact: true }).selectOption(String(item.id));
  await dialog.getByLabel('Ngày dự kiến', { exact: true }).fill('2026-12-16');
  const duplicate = page.waitForResponse((r) => apiPath(r) === '/api/maintenances' && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Tạo phiếu', exact: true }).click();
  expect((await duplicate).status()).toBe(409);
  await expect(dialog.getByRole('alert')).toContainText('đã tồn tại');
});

test('Deleting referenced assets and categories shows conflict and preserves history', async ({ page, request }) => {
  const cat = await category(request);
  const item = await asset(request, { category_id: cat.id });
  const maintenance = await json(await request.post('/api/maintenances', { data: {
    maintenance_code: unique('E2E-HISTORY'), asset_id: item.id, title: 'Lịch sử cần giữ', scheduled_date: '2026-12-15',
  } }), 201);
  await page.goto('/assets');
  await expect(rowFor(page, item.asset_code)).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  const assetDelete = page.waitForResponse((r) => apiPath(r) === '/api/assets/' + item.id && r.request().method() === 'DELETE');
  await rowFor(page, item.asset_code).getByRole('button', { name: 'Xóa', exact: true }).click();
  expect((await assetDelete).status()).toBe(409);
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(rowFor(page, item.asset_code)).toBeVisible();
  expect((await json(await request.get('/api/maintenances/' + maintenance.id))).asset_id).toBe(item.id);
  await page.goto('/categories');
  page.once('dialog', (dialog) => dialog.accept());
  const categoryDelete = page.waitForResponse((r) => apiPath(r) === '/api/categories/' + cat.id && r.request().method() === 'DELETE');
  await rowFor(page, cat.code).getByRole('button', { name: 'Xóa', exact: true }).click();
  expect((await categoryDelete).status()).toBe(409);
  await expect(page.getByRole('alert')).toBeVisible();
  await page.reload();
  await expect(rowFor(page, cat.code)).toBeVisible();
});

test('Dashboard API failure is visible and retry returns to real data', async ({ page, request }) => {
  let failing = true;
  await page.route('**/api/assets', async (route) => {
    if (failing) await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ status: 503, message: 'Kết nối thử nghiệm bị gián đoạn.' }) });
    else await route.continue();
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Kết nối thử nghiệm bị gián đoạn.');
  await expect(page.locator('.stat-card')).toHaveCount(0);
  await expect(page.locator('tbody tr')).toHaveCount(0);
  const realAssets = await json(await request.get('/api/assets'));
  failing = false;
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.locator('.stat-card').filter({ hasText: 'Tổng tài sản' }).locator('strong')).toHaveText(String(realAssets.length));
});

test('Simulated camera decodes frames containing a real backend QR image', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const response = await fetch('/api/qr/CAM-001');
      if (!response.ok) throw new Error('Cannot load real QR for simulated camera');
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = document.createElement('canvas');
      canvas.width = 480; canvas.height = 480;
      const context = canvas.getContext('2d');
      const draw = () => {
        context.fillStyle = '#ffffff'; context.fillRect(0, 0, 480, 480);
        context.drawImage(bitmap, 80, 80, 320, 320);
      };
      draw();
      const stream = canvas.captureStream(10);
      window.__e2eCameraTracks = stream.getTracks();
      const timer = setInterval(() => {
        if (stream.getTracks().every((track) => track.readyState === 'ended')) {
          clearInterval(timer); bitmap.close();
        } else draw();
      }, 100);
      return stream;
    };
  });
  await page.goto('/scan');
  await page.getByRole('button', { name: 'Bật camera', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Tắt camera', exact: true })).toBeVisible();
  await expect.poll(() => page.getByLabel('Camera quét QR', { exact: true }).evaluate((video) => video.videoWidth)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Quét khung hình', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Kết quả tra cứu' })).toContainText('CAM-001');
  await page.getByRole('button', { name: 'Tắt camera', exact: true }).click();
  expect(await page.evaluate(() => window.__e2eCameraTracks.every((track) => track.readyState === 'ended'))).toBe(true);
  await page.getByRole('button', { name: 'Bật camera', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Tắt camera', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Quản lý Tài sản', exact: true }).click();
  expect(await page.evaluate(() => window.__e2eCameraTracks.every((track) => track.readyState === 'ended'))).toBe(true);
});

test('QR downloads a PNG, reports download errors and prints the matching safe asset label', async ({ page, request }) => {
  const item = await asset(request, {
    asset_code: 'QR/<&"\'-' + randomUUID().slice(0, 8),
    name: '<img src=x onerror="window.__qrUnsafe=1">',
    location: 'Phòng in QR',
  });
  await page.addInitScript(() => {
    window.__qrPrintCount = 0;
    window.print = () => { window.__qrPrintCount += 1; };
  });
  await page.goto('/assets?asset_id=' + item.id);
  const detail = page.getByRole('region', { name: 'Chi tiết tài sản', exact: true });
  await expect(detail).toContainText(item.asset_code);
  const downloaded = page.waitForEvent('download');
  await detail.getByRole('button', { name: 'Tải ảnh QR', exact: true }).click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe('asset-' + item.id + '.png');
  const image = await readFile(await download.path());
  expect(image.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

  const qrPath = (url) => url.pathname === '/api/qr' && url.searchParams.get('assetCode') === item.asset_code;
  await page.route(qrPath, (route) => route.fulfill({
    status: 404, contentType: 'application/json',
    body: JSON.stringify({ status: 404, message: 'Tài sản không còn tồn tại.' }),
  }));
  await detail.getByRole('button', { name: 'Tải ảnh QR', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Tài sản không còn tồn tại.');
  await page.unroute(qrPath);

  await page.goto('/scan');
  await page.getByLabel('Ảnh QR', { exact: true }).setInputFiles({
    name: 'downloaded-label-with-arbitrary-name.png', mimeType: 'image/png', buffer: image,
  });
  const result = page.getByRole('region', { name: 'Kết quả tra cứu', exact: true });
  await expect(result).toContainText(item.asset_code);
  await result.getByRole('link', { name: 'Xem chi tiết tài sản', exact: true }).click();
  await page.getByRole('region', { name: 'Chi tiết tài sản', exact: true })
    .getByRole('link', { name: 'In mã QR', exact: true }).click();
  await expect(page).toHaveURL(new RegExp('/assets/' + item.id + '/qr/print$'));
  await expect(page.getByRole('heading', { name: 'In mã QR', exact: true, level: 1 })).toBeVisible();
  await expect(page.getByText(item.asset_code, { exact: true })).toBeVisible();
  await expect(page.getByText(item.name, { exact: true })).toBeVisible();
  const printedImage = page.getByRole('img', { name: 'Mã QR của ' + item.asset_code, exact: true });
  await expect(printedImage).toBeVisible();
  await expect.poll(() => printedImage.evaluate((element) => element.complete && element.naturalWidth > 0)).toBe(true);
  expect(await page.evaluate(() => window.__qrUnsafe)).toBeUndefined();
  expect(await page.evaluate(() => window.__qrPrintCount)).toBe(0);
  const printButton = page.getByRole('button', { name: 'In tem QR', exact: true });
  await expect(printButton).toBeEnabled();
  await printButton.click();
  expect(await page.evaluate(() => window.__qrPrintCount)).toBe(1);
  await page.screenshot({ path: 'test-results/e2e/qr-print-screen.png', fullPage: true });
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toBeHidden();
  await expect(printButton).toBeHidden();
  const printedLabelContainer = page.getByRole('region', { name: 'Tem QR tài sản', exact: true });
  await expect(printedLabelContainer).toHaveCSS('box-shadow', 'none');
  await expect(printedLabelContainer).toHaveCSS('padding', '0px');
  await expect(printedLabelContainer).toHaveCSS('border-radius', '0px');
  await expect(printedImage).toBeVisible();
  await page.screenshot({ path: 'test-results/e2e/qr-print-paper.png', fullPage: true });
  await page.emulateMedia({ media: 'screen' });
});

async function expectReport(page, assets, categories, maintenances) {
  const totals = page.getByRole('region', { name: 'Tổng hợp tài sản', exact: true });
  for (const [label, value] of [
    ['Tổng tài sản', assets.length],
    ['Đang hoạt động', assets.filter((item) => item.status === 'active').length],
    ['Đang bảo trì', assets.filter((item) => item.status === 'maintenance').length],
    ['Hỏng', assets.filter((item) => item.status === 'broken').length],
  ]) {
    await expect(totals.locator('.stat-card').filter({ has: page.getByText(label, { exact: true }) }).locator('strong')).toHaveText(String(value));
  }
  const groups = page.getByRole('region', { name: 'Thống kê tài sản theo danh mục', exact: true });
  await expect(groups.locator('tbody tr')).toHaveCount(categories.length);
  for (const category of categories) {
    const items = assets.filter((item) => item.category_id === category.id);
    const row = groups.locator('tbody tr').filter({ has: page.getByRole('cell', { name: category.name, exact: true }) });
    await expect(row.getByRole('cell')).toHaveText([
      category.name, String(items.length),
      ...['active', 'maintenance', 'broken'].map((status) => String(items.filter((item) => item.status === status).length)),
    ]);
  }
  const selectedIds = new Set(assets.map((item) => item.id));
  const maintenanceItems = maintenances.filter((item) => selectedIds.has(item.asset_id));
  const maintenance = page.getByRole('region', { name: 'Thống kê phiếu bảo trì', exact: true });
  for (const [status, label] of [['pending', 'Chờ xử lý'], ['in-progress', 'Đang xử lý'], ['done', 'Hoàn tất']]) {
    await expect(maintenance.locator('.report-maintenance-card')
      .filter({ has: page.getByText(label, { exact: true }) }).locator('strong'))
      .toHaveText(String(maintenanceItems.filter((item) => item.status === status).length));
  }
  await expect(maintenance.locator('.panel-header strong')).toHaveText(String(maintenanceItems.length));
}

test('Reports show real snapshot totals and keep asset and maintenance filters consistent', async ({ page, request }) => {
  const first = await category(request);
  const second = await category(request);
  const active = await asset(request, { category_id: first.id, status: 'active' });
  const broken = await asset(request, { category_id: first.id, status: 'broken' });
  const outside = await asset(request, { category_id: second.id, status: 'broken' });
  for (const [item, status] of [[active, 'pending'], [broken, 'done'], [outside, 'in-progress']]) {
    await json(await request.post('/api/maintenances', { data: {
      maintenance_code: unique('E2E-REPORT'), asset_id: item.id, title: 'Đối chiếu báo cáo',
      scheduled_date: '2026-12-15', status, completed_date: status === 'done' ? '2026-12-14' : null,
    } }), 201);
  }
  const assets = await json(await request.get('/api/assets'));
  const categories = await json(await request.get('/api/categories'));
  const maintenances = await json(await request.get('/api/maintenances'));
  await page.goto('/reports');
  await expect(page.getByRole('heading', { name: 'Báo cáo', level: 1, exact: true })).toBeVisible();
  await expectReport(page, assets, categories, maintenances);
  await page.screenshot({ path: 'test-results/e2e/reports-healthy.png', fullPage: true });

  await page.getByRole('combobox', { name: 'Danh mục báo cáo', exact: true }).selectOption(String(first.id));
  await expectReport(page, assets.filter((item) => item.category_id === first.id), [first], maintenances);
  const filteredResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/api/reports/overview' && url.searchParams.get('category_id') === String(first.id) &&
      url.searchParams.get('status') === 'broken';
  });
  await page.getByRole('combobox', { name: 'Trạng thái tài sản báo cáo', exact: true }).selectOption('broken');
  expect((await filteredResponse).status()).toBe(200);
  await expectReport(page, [broken], [first], maintenances);
  await page.getByRole('combobox', { name: 'Trạng thái tài sản báo cáo', exact: true }).selectOption('maintenance');
  await expect(page.getByText('Không có tài sản phù hợp bộ lọc.', { exact: true })).toBeVisible();
  await expectReport(page, [], [first], maintenances);

  await page.getByRole('combobox', { name: 'Danh mục báo cáo', exact: true }).selectOption('');
  await page.getByRole('combobox', { name: 'Trạng thái tài sản báo cáo', exact: true }).selectOption('');
  await expectReport(page, assets, categories, maintenances);
});

test('Reports hide partial data on API failure and retry with real data', async ({ page, request }) => {
  let failing = true;
  await page.route('**/api/reports/overview**', (route) => failing ? route.fulfill({
    status: 503, contentType: 'application/json',
    body: JSON.stringify({ status: 503, message: 'Báo cáo tạm thời không khả dụng.' }),
  }) : route.continue());
  await page.goto('/reports');
  await expect(page.getByRole('alert')).toContainText('Báo cáo tạm thời không khả dụng.');
  await expect(page.getByRole('region', { name: 'Tổng hợp tài sản', exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Thống kê phiếu bảo trì', exact: true })).toHaveCount(0);
  const assets = await json(await request.get('/api/assets'));
  const categories = await json(await request.get('/api/categories'));
  const maintenances = await json(await request.get('/api/maintenances'));
  failing = false;
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expectReport(page, assets, categories, maintenances);
});

test('Denied camera access shows an error and manual lookup still uses the real scan API', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Camera permission denied for test', 'NotAllowedError');
    };
  });
  await page.goto('/scan');
  await page.getByRole('button', { name: 'Bật camera', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Không thể mở camera');
  await expect(page.getByRole('button', { name: 'Bật camera', exact: true })).toBeEnabled();
  await expect(page.getByRole('region', { name: 'Kết quả tra cứu', exact: true })).toHaveCount(0);
  await page.getByLabel('Mã tài sản', { exact: true }).fill('CAM-001');
  await page.getByRole('button', { name: 'Tra cứu', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Kết quả tra cứu', exact: true })).toContainText('CAM-001');
});


test('Asset form constraints and rejected whitespace do not create phantom rows', async ({ page, request }) => {
  const before = await json(await request.get('/api/assets'));
  let posts = 0;
  page.on('request', (sent) => {
    if (new URL(sent.url()).pathname === '/api/assets' && sent.method() === 'POST') posts += 1;
  });
  await page.goto('/assets');
  await page.getByRole('button', { name: '+ Thêm tài sản', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const code = dialog.getByLabel('Mã tài sản', { exact: true });
  const price = dialog.getByLabel('Giá mua (VND)', { exact: true });
  await dialog.getByLabel('Tên thiết bị', { exact: true }).fill('Dữ liệu không được tạo');
  await dialog.getByRole('button', { name: 'Lưu tài sản', exact: true }).click();
  expect(await code.evaluate((input) => input.validity.valueMissing)).toBe(true);
  expect(posts).toBe(0);
  await code.fill(unique('E2E-INVALID'));
  await price.fill('-0.01');
  await dialog.getByRole('button', { name: 'Lưu tài sản', exact: true }).click();
  expect(await price.evaluate((input) => input.validity.rangeUnderflow)).toBe(true);
  expect(posts).toBe(0);
  await price.fill('0');
  await code.fill('   ');
  expect((await saveAsset(page)).status()).toBe(400);
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog).toBeVisible();
  expect(posts).toBe(1);
  expect(await json(await request.get('/api/assets'))).toHaveLength(before.length);
});

test('A delayed real asset response cannot overwrite the latest category filter', async ({ page, request }) => {
  const first = await category(request);
  const second = await category(request);
  const stale = await asset(request, { category_id: first.id });
  const latest = await asset(request, { category_id: second.id });
  await page.goto('/assets');
  await expect(rowFor(page, latest.asset_code)).toBeVisible();
  let releaseSlow;
  let markCaptured;
  let markFinished;
  const gate = new Promise((resolve) => { releaseSlow = resolve; });
  const captured = new Promise((resolve) => { markCaptured = resolve; });
  const finished = new Promise((resolve) => { markFinished = resolve; });
  const slowMatch = (url) => url.pathname === '/api/assets' && url.searchParams.get('category_id') === String(first.id);
  await page.route(slowMatch, async (route) => {
    try {
      const response = await route.fetch();
      markCaptured();
      await gate;
      await route.fulfill({ response });
    } finally {
      markFinished();
    }
  });
  try {
    await page.getByRole('combobox', { name: 'Lọc danh mục', exact: true }).selectOption(String(first.id));
    await captured;
    const fastResponse = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === '/api/assets' && url.searchParams.get('category_id') === String(second.id);
    });
    await page.getByRole('combobox', { name: 'Lọc danh mục', exact: true }).selectOption(String(second.id));
    expect((await fastResponse).status()).toBe(200);
    await expect(rowFor(page, latest.asset_code)).toBeVisible();
    await expect(rowFor(page, stale.asset_code)).toHaveCount(0);
    releaseSlow();
    await finished;
    await expect(page.getByRole('combobox', { name: 'Lọc danh mục', exact: true })).toHaveValue(String(second.id));
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(rowFor(page, latest.asset_code)).toBeVisible();
    await expect(rowFor(page, stale.asset_code)).toHaveCount(0);
  } finally {
    releaseSlow();
    await page.unroute(slowMatch);
  }
});

test('Maintenance PUT and DELETE persist in the Web journal and refresh report counts', async ({ page, request }) => {
  const first = await category(request);
  const second = await category(request);
  const originalAsset = await asset(request, { category_id: first.id, status: 'active' });
  const reassignedAsset = await asset(request, { category_id: second.id, status: 'broken' });
  const body = {
    maintenance_code: unique('E2E-MUTATION'), asset_id: originalAsset.id,
    title: 'Phiếu chờ cập nhật', scheduled_date: '2026-12-20',
    status: 'pending', cost: '1000.50', notes: 'Ghi chú trước cập nhật',
  };
  const maintenance = await json(await request.post('/api/maintenances', { data: body }), 201);
  await page.goto('/maintenance');
  await expect(rowFor(page, body.maintenance_code)).toBeVisible();
  const replacement = {
    ...body, asset_id: reassignedAsset.id, title: 'Phiếu đã cập nhật API',
    status: 'done', completed_date: '2026-12-19', cost: '2500.25', result: 'Hoàn tất kiểm tra',
  };
  const updated = await json(await request.put('/api/maintenances/' + maintenance.id, { data: replacement }));
  expect(updated).toMatchObject({
    id: maintenance.id, asset_id: reassignedAsset.id, status: 'done', completed_date: '2026-12-19', cost: 2500.25,
  });
  await page.reload();
  await expect(rowFor(page, body.maintenance_code)).toContainText('Phiếu đã cập nhật API');
  await page.getByRole('button', { name: 'Xem phiếu ' + body.maintenance_code, exact: true }).click();
  const detail = page.getByRole('region', { name: 'Chi tiết phiếu bảo trì', exact: true });
  await expect(detail).toContainText(reassignedAsset.asset_code);
  await expect(detail).toContainText('2026-12-19');
  await expect(detail).toContainText('2.500,25');
  await page.getByRole('combobox', { name: 'Tài sản', exact: true }).selectOption(String(originalAsset.id));
  await expect(rowFor(page, body.maintenance_code)).toHaveCount(0);
  await expect(page.getByText('Không có phiếu bảo trì phù hợp bộ lọc.', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Tài sản', exact: true }).selectOption(String(reassignedAsset.id));
  await expect(rowFor(page, body.maintenance_code)).toBeVisible();

  const snapshot = page.waitForResponse((response) => apiPath(response) === '/api/reports/overview');
  await page.goto('/reports');
  expect((await snapshot).status()).toBe(200);
  await page.getByRole('combobox', { name: 'Danh mục báo cáo', exact: true }).selectOption(String(second.id));
  await page.getByRole('combobox', { name: 'Trạng thái tài sản báo cáo', exact: true }).selectOption('broken');
  await expectReport(page, [reassignedAsset], [second], [updated]);
  const filtered = await json(await request.get('/api/reports/overview', {
    params: { category_id: second.id, status: 'broken' },
  }));
  expect(filtered.maintenances).toMatchObject({ total: 1, pending: 0, in_progress: 0, done: 1 });

  expect((await request.delete('/api/maintenances/' + maintenance.id)).status()).toBe(204);
  expect((await request.get('/api/maintenances/' + maintenance.id)).status()).toBe(404);
  await page.getByRole('button', { name: 'Tải lại báo cáo', exact: true }).click();
  await expectReport(page, [reassignedAsset], [second], []);
  await page.reload();
  await page.getByRole('combobox', { name: 'Danh mục báo cáo', exact: true }).selectOption(String(second.id));
  await page.getByRole('combobox', { name: 'Trạng thái tài sản báo cáo', exact: true }).selectOption('broken');
  await expectReport(page, [reassignedAsset], [second], []);
  await page.goto('/maintenance');
  await page.getByRole('combobox', { name: 'Tài sản', exact: true }).selectOption(String(reassignedAsset.id));
  await expect(rowFor(page, body.maintenance_code)).toHaveCount(0);
  await expect(page.getByText('Không có phiếu bảo trì phù hợp bộ lọc.', { exact: true })).toBeVisible();
  expect((await json(await request.get('/api/assets/' + originalAsset.id))).status).toBe('active');
  expect((await json(await request.get('/api/assets/' + reassignedAsset.id))).status).toBe('broken');
});

test('A corrupt QR upload clears results and manual lookup still resolves real data', async ({ page }) => {
  await page.goto('/scan?assetCode=CAM-001');
  const result = page.getByRole('region', { name: 'Kết quả tra cứu', exact: true });
  await expect(result).toContainText('CAM-001');
  await page.getByLabel('Ảnh QR', { exact: true }).setInputFiles({
    name: 'CAM-001.png', mimeType: 'image/png', buffer: Buffer.from('not a valid PNG image'),
  });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(result).toHaveCount(0);
  await page.getByLabel('Mã tài sản', { exact: true }).fill('CAM-001');
  const lookup = page.waitForResponse((response) => apiPath(response) === '/api/scan' && response.request().method() === 'GET');
  await page.getByRole('button', { name: 'Tra cứu', exact: true }).click();
  expect((await lookup).status()).toBe(200);
  await expect(result).toContainText('Camera an ninh sảnh chính');
  await expect(page.getByRole('alert')).toHaveCount(0);
});
