# Hệ thống Quản lý Tài sản và Thiết bị An ninh

## Yêu cầu môi trường

- Java 21 và Maven 3.6.3+ cho backend Spring Boot; Node.js 18+ cho frontend React.
- Docker Desktop và Docker Compose cho MySQL 8.0 hoặc chạy toàn bộ hệ thống.

## Tài liệu

- [Thiết kế 4 bảng CSDL và migration](docs/database-schema.md)
- [API CRUD danh mục, tài sản, bộ lọc và QR](docs/api-crud.md)
- [API Maintenance](docs/maintenance-api.md)
- [Sơ đồ kiến trúc và ERD](docs/architecture.md)
- [Quy trình Git và Pull Request](docs/git-workflow.md)

## Chạy local

Từ thư mục `security-asset-management`, tạo cấu hình local nếu chưa có:

```powershell
Copy-Item .env.example .env
Copy-Item backend/.env.example backend/.env
docker compose up -d mysql
```

Backend Spring Boot tự đọc `.env` của thư mục dự án và `backend/.env`. Điều chỉnh thông tin kết nối nếu MySQL dùng cổng hoặc mật khẩu khác. Nếu CSDL đang dùng schema cũ, áp dụng migration theo [hướng dẫn](docs/database-schema.md#csdl-đã-có-schema-cũ) trước khi gọi API.

Mở terminal cho backend:

```powershell
cd backend
mvn spring-boot:run
```

Mở terminal khác cho frontend:

```powershell
cd frontend
npm install
npm run dev
```

API tại `http://localhost:5000/api`, frontend tại `http://localhost:5173`. Backend và Docker đều dùng thư mục `backend/`.

## Chạy toàn bộ bằng Docker

```powershell
docker compose --profile fullstack up -d --build
```

phpMyAdmin tùy chọn:

```powershell
docker compose --profile tools up -d
```

## Kiểm tra

```powershell
# Ràng buộc schema và migration
python database/tests/verify_schema.py

# Build Spring Boot, kiểm tra CRUD/bộ lọc/QR/Maintenance với MySQL thật
python backend/scripts/verify_api.py
```

Kiểm tra HTTP cần Java 21, Maven, Python 3 và Docker. Cả hai script dùng container MySQL tạm, không dùng volume hoặc CSDL đang chạy của dự án, và tự dọn dẹp tài nguyên thử nghiệm.
