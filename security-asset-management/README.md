# Hệ thống Quản lý Tài sản và Thiết bị An ninh

## Môi trường

- Java 21 và Maven cho backend Spring Boot; Node.js 20+ cho frontend React và kiểm thử trình duyệt.
- Docker Desktop và Docker Compose cho MySQL hoặc chạy toàn bộ hệ thống.

## Chạy bằng Docker

Từ thư mục `security-asset-management`:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose --profile fullstack up -d --build
```

Giao diện: http://localhost:5173. API tài sản: http://localhost:5000/api/assets.

CSDL đã có schema hiện tại cần chạy migration 002 một lần để bổ sung danh mục; build lại không tự cập nhật volume MySQL:

```powershell
docker compose cp database/migrations/002_expand_security_categories.sql mysql:/tmp/002_expand_security_categories.sql
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot < /tmp/002_expand_security_categories.sql'
```

CSDL rất cũ cần migration 001 trước; xem [hướng dẫn schema](docs/database-schema.md). CSDL mới đã có 8 danh mục trong init.sql. Không xóa volume để cập nhật danh mục.

## Chạy local

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
docker compose up -d mysql
```

Terminal backend:

```powershell
cd backend
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
mvn spring-boot:run
```

Terminal frontend:

```powershell
cd frontend
npm ci
npm run dev
```

React mặc định gọi /api cùng origin. Vite chuyển tiếp tới localhost:5000 khi chạy local và backend:5000 trong Docker. Nếu backend chạy cổng khác, đặt API_PROXY_TARGET; frontend/.env.example có mẫu. VITE_API_BASE_URL chỉ cần khi dùng API công khai riêng, khi đó backend cần cho phép origin qua CORS.

## Chức năng giao diện

- /: số lượng tài sản hiện tại từ API; lỗi kết nối được báo rõ, dữ liệu rỗng hiển thị 0.
- /categories: tạo, sửa, xóa danh mục; xử lý lỗi trùng mã/tên và danh mục có tài sản.
- /assets: CRUD, lọc danh mục/trạng thái, tìm kiếm, chi tiết và tải ảnh QR. Form sửa gửi đầy đủ thuộc tính và giữ assigned_user_id hiện có.
- /scan: nhập mã, đọc nội dung ảnh QR thật hoặc quét khung hình camera rồi tra cứu MySQL. Camera cần quyền truy cập và HTTPS hoặc localhost; lịch sử chỉ giữ trong phiên.
- /maintenance: danh sách, chi tiết, bộ lọc và tạo phiếu. Phiếu mới chưa phân công kỹ thuật viên; hệ thống chưa có API quản lý User.

## Kiểm thử

```powershell
python database/tests/verify_schema.py
python backend/scripts/verify_api.py

cd frontend
npm ci
npx playwright install chromium
python scripts/verify_e2e.py
```

Các runner tạo MySQL tạm và các tiến trình/cổng riêng, tự dọn khi kết thúc; không dùng CSDL/volume dự án. E2E chạy Chromium qua giao diện thật và API Spring Boot. Xem [hướng dẫn E2E](docs/e2e-acceptance.md).

## Tài liệu

- [Thiết kế CSDL và migration](docs/database-schema.md)
- [Danh mục thiết bị](docs/device-catalog.md)
- [API danh mục, tài sản và QR](docs/api-crud.md)
- [API Maintenance](docs/maintenance-api.md)
- [Kiến trúc và ERD](docs/architecture.md)
- [Quy trình Git](docs/git-workflow.md)
