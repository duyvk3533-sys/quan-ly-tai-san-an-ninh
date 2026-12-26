# Hệ thống Quản lý Tài sản và Thiết bị An ninh (`quan-ly-tai-san-an-ninh`)

Ứng dụng web quản lý vòng đời tài sản và thiết bị an ninh (camera giám sát, kiểm soát truy cập, cảm biến, thiết bị mạng, máy chủ, thiết bị truyền tin, thiết bị chuyên dụng...), hỗ trợ sinh/tải/in/quét mã QR Code, quản lý lịch sử & chi phí bảo trì, cảnh báo hết bảo hành, báo cáo xuất CSV (Excel) và xác thực phân quyền JWT theo 3 vai trò.

---

## Công nghệ sử dụng

| Thành phần | Công nghệ |
| --- | --- |
| **Backend** | Java 21, Spring Boot 4.0.10, Maven, Spring MVC, Spring JDBC, Bean Validation, Spring Security Crypto (BCrypt), JWT (HS256), ZXing (QR PNG) |
| **Frontend** | React 18, Vite 5, React Router DOM 6, Axios, Tailwind CSS 3 |
| **Cơ sở dữ liệu** | MySQL 8.0 (`InnoDB`, `utf8mb4`), 4 bảng cốt lõi: `users`, `categories`, `assets`, `maintenances` (50 thiết bị, 11 danh mục, 20 phiếu bảo trì, 5 tài khoản) |
| **Triển khai & Kiểm thử** | Docker Compose (`--profile fullstack`, `--profile tools`), PowerShell Regression Suite (63 Test Cases + ZXing), Python API/Backup/Fullstack scripts, Playwright E2E |

---

## Hướng dẫn khởi chạy nhanh bằng Docker

```powershell
cd security-asset-management
Copy-Item .env.example .env
docker compose --profile fullstack up -d --build
```

- **Frontend:** `http://localhost:5173` (tự chuyển sang `/login` nếu chưa đăng nhập)
- **Backend API:** `http://localhost:5000/api`
- **MySQL:** `localhost:3306` (`security_asset_db`)

### Tài khoản thử nghiệm (mật khẩu chung: `SecurityDemo2026!`)
| Tài khoản | Vai trò | Phạm vi sử dụng |
| --- | --- | --- |
| `admin` | Quản trị viên | Toàn quyền (7 mục menu): quản lý tài sản, danh mục, người dùng (`/users`), bảo trì, giá mua & xuất CSV |
| `tech_nguyena` | Kỹ thuật viên | 5 mục menu: xem tài sản, quét QR, lập/sửa/hoàn tất phiếu bảo trì, xem báo cáo & cảnh báo bảo hành |
| `staff_guard1` | Nhân viên bảo vệ | 3 mục menu: Tổng quan, xem danh sách tài sản (ẩn giá mua) & Quét QR |

---

## API chính

- **Xác thực:** `POST /api/auth/login`, `GET /api/auth/me`
- **Quản lý tài khoản (`admin`):** `GET/POST /api/users`, `GET/PUT /api/users/{id}`, `PUT /api/users/{id}/lock`, `PUT /api/users/{id}/unlock`
- **Danh mục & Tài sản:** `GET/POST/PUT/DELETE /api/categories`, `GET/POST/PUT/DELETE /api/assets` (lọc `category_id`, `status`)
- **QR Code & Quét mã:** `GET /api/assets/{id}/qr`, `GET /api/qr/{assetCode}`, `GET /api/scan/{assetCode}`
- **Bảo trì:** `GET/POST/PUT/DELETE /api/maintenances` (lọc `asset_id`, `status`)
- **Báo cáo & Xuất CSV:** `GET /api/reports/overview`, `GET /api/reports/expiring-warranties?days=30..90`, `GET /api/reports/maintenance-costs`, `GET /api/reports/export/assets`, `GET /api/reports/export/maintenances`

---

## Kiểm thử & Tài liệu chi tiết

Chạy bộ Regression Test tự động (**63 Test Cases**, bao gồm JWT/RBAC, xuất CSV UTF-8 BOM, báo cáo bảo hành/chi phí, quản lý người dùng và giải mã 55 ảnh QR bằng ZXing):

```powershell
cd security-asset-management
powershell -ExecutionPolicy Bypass -File tests\regression\regression_test.ps1
```

Tài liệu trong `security-asset-management/docs/`:
- [Kiến trúc & ERD](security-asset-management/docs/architecture.md)
- [Thiết kế CSDL 4 bảng](security-asset-management/docs/database-schema.md)
- [API CRUD & QR](security-asset-management/docs/api-crud.md)
- [API Bảo trì](security-asset-management/docs/maintenance-api.md)
- [Xác thực JWT, Phân quyền & Xuất CSV](security-asset-management/docs/auth-and-export.md)
- [Bộ Test Cases & Regression Test](security-asset-management/docs/test-cases.md)
- [Quy trình Git & Pull Request](security-asset-management/docs/git-workflow.md)
