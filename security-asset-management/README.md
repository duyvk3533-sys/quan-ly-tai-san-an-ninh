# Hệ thống Quản lý Tài sản và Thiết bị An ninh

## Yêu cầu môi trường
- Node.js (v18+) hoặc dùng trực tiếp Docker Compose (`--profile fullstack`)
- Docker & Docker Compose (để chạy MySQL 8.0 và đồng bộ môi trường nhóm)

## Kiến trúc & Quy trình nhóm
- Thiết kế 4 bảng CSDL, thuộc tính và migration: [docs/database-schema.md](./docs/database-schema.md)
- Sơ đồ triển khai, thành phần & ERD: [docs/architecture.md](./docs/architecture.md)
- Quy trình nhánh Git & Pull Request: [docs/git-workflow.md](./docs/git-workflow.md)

## Đồng bộ môi trường cho thành viên mới

1. **Sao chép file cấu hình môi trường mẫu**
   ```bash
   cd security-asset-management
   cp .env.example .env
   cp backend/.env.example backend/.env
   ```
   *(Trên Windows PowerShell dùng `Copy-Item .env.example .env` và `Copy-Item backend/.env.example backend/.env`)*

2. **Cách 1 (Khuyến nghị khi dev): Chỉ chạy MySQL bằng Docker + chạy Node local**
   ```bash
   docker compose up -d
   ```
   Sau đó khởi động Backend & Frontend:
   ```bash
   # Terminal 1 - Backend
   cd backend
   npm install
   npm run dev

   # Terminal 2 - Frontend
   cd frontend
   npm install
   npm run dev
   ```

3. **Cách 2: Đồng bộ chạy toàn bộ stack bằng Docker (MySQL + Backend + Frontend)**
   ```bash
   docker compose --profile fullstack up -d --build
   ```
   *(Tùy chọn mở thêm phpMyAdmin tại `http://localhost:8080`: `docker compose --profile tools up -d`)*

4. **CSDL đã có dữ liệu**
   Không xóa volume để áp dụng schema mới. Xem [hướng dẫn nâng cấp CSDL](./docs/database-schema.md#csdl-đã-có-schema-cũ) và chạy migration một lần sau khi sao lưu.

## Kiểm tra thiết kế CSDL

```powershell
python database/tests/verify_schema.py
```

Cần Python 3 và Docker Desktop. Kiểm tra dùng container MySQL 8.0 tạm và tự dọn dẹp, không truy cập CSDL đang dùng.
