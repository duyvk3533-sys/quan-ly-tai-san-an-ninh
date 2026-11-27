# Hệ thống Quản lý Tài sản và Thiết bị An ninh

## Yêu cầu môi trường
- Node.js (v18+)
- Docker & Docker Compose (để chạy MySQL 8.0)

## Kiến trúc hệ thống
- Xem chi tiết sơ đồ triển khai (Deployment Diagram), sơ đồ thành phần (Component Diagram) và ERD tại [docs/architecture.md](./docs/architecture.md).

## Hướng dẫn cài đặt & Khởi chạy

1. **Khởi động Database (MySQL)**
   ```bash
   docker compose up -d
   ```
   *(Nếu thay đổi `database/init.sql` và muốn khởi tạo lại từ đầu: `docker compose down -v && docker compose up -d`)*
2. **Khởi động Backend**
   ```bash
   cd backend
   npm install
   npm run dev
   ```
3. **Khởi động Frontend**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
