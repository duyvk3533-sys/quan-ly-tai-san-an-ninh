# Đặc tả Đăng nhập (JWT), Phân quyền (RBAC) & Xuất Báo cáo

Tài liệu đặc tả các tính năng Tuần 7 cho hệ thống **Quản lý Tài sản và Thiết bị An ninh**.

---

## 1. Xác thực JWT (`/api/auth`)

### Endpoints
| Phương thức | Đường dẫn | Quyền truy cập | Kết quả |
| --- | --- | --- | --- |
| `POST` | `/api/auth/login` | Công khai | `200`, trả về `token`, `token_type` (`Bearer`), `expires_at` (ISO-8601 UTC) và thông tin `user` |
| `GET` | `/api/auth/me` | Đã đăng nhập | `200`, trả về thông tin người dùng hiện tại từ DB |

### Tài khoản demo (`database/init.sql`, mật khẩu chung: `SecurityDemo2026!`)
| Username | Vai trò (`role`) | Mô tả |
| --- | --- | --- |
| `admin` | `admin` | Quản trị viên Hệ thống (toàn quyền) |
| `tech_nguyena` | `technician` | Kỹ thuật viên (xem toàn hệ thống + tạo/cập nhật phiếu bảo trì) |
| `tech_tranb` | `technician` | Kỹ thuật viên |
| `tech_lec` | `technician` | Kỹ thuật viên |
| `staff_guard1` | `staff` | Nhân viên bảo vệ (chỉ xem, quét QR và xem/xuất báo cáo) |

### Quy tắc truyền Token
- Mặc định truyền qua HTTP Header: `Authorization: Bearer <token>`.
- Riêng các đường dẫn tải ảnh/file bằng trình duyệt (`GET /api/assets/{id}/qr`, `GET /api/qr/**`, `GET /api/reports/export/**`) hỗ trợ thêm query parameter `?token=<token>`.
- Thiếu token, token sai chữ ký, hết hạn hoặc tài khoản bị khóa (`is_active = FALSE`) trả về `401 Unauthorized` (JSON `ApiError`).

---

## 2. Ma trận phân quyền (RBAC)

| Chức năng / Endpoint | `admin` | `technician` | `staff` | Chưa đăng nhập |
| --- | :---: | :---: | :---: | :---: |
| `GET /api/categories/**`, `GET /api/assets/**` | ✅ | ✅ | ✅ *(ẩn giá mua trên UI)* | `401` |
| `POST / PUT / DELETE /api/categories/**` | ✅ | `403` | `403` | `401` |
| `POST / PUT / DELETE /api/assets/**` | ✅ | `403` | `403` | `401` |
| `GET /api/assets/{id}/qr`, `GET /api/qr/**`, `GET /api/scan/**` | ✅ | ✅ | ✅ | `401` |
| `GET /api/maintenances/**` | ✅ | ✅ | `403` | `401` |
| `POST / PUT /api/maintenances/**` | ✅ | ✅ | `403` | `401` |
| `DELETE /api/maintenances/**` | ✅ | `403` | `403` | `401` |
| `GET /api/reports/overview` | ✅ | ✅ | `403` | `401` |
| `GET /api/reports/export/**` | ✅ | `403` | `403` | `401` |

---

## 3. Xuất báo cáo CSV (tương thích Excel tiếng Việt)

| Phương thức | Đường dẫn | Tham số lọc | File tải về |
| --- | --- | --- | --- |
| `GET` | `/api/reports/export/assets` | `category_id`, `status` (`active\|maintenance\|broken`) | `bao-cao-tai-san.csv` (`text/csv; charset=UTF-8`, có UTF-8 BOM) |
| `GET` | `/api/reports/export/maintenances` | `asset_id`, `status` (`pending\|in-progress\|done`) | `bao-cao-bao-tri.csv` (`text/csv; charset=UTF-8`, có UTF-8 BOM) |

- File CSV được thêm **UTF-8 BOM (`0xEF 0xBB 0xBF`)** để mở trực tiếp bằng Microsoft Excel không bị lỗi phông tiếng Việt.
- Header `Cache-Control: no-store` đảm bảo dữ liệu xuất ra luôn phản ánh trạng thái mới nhất trong MySQL.

---

## 4. Biến môi trường bảo mật

| Biến | Mặc định (dev) | Mô tả |
| --- | --- | --- |
| `JWT_SECRET` | `security-asset-dev-jwt-secret-change-in-production-2026` | Khóa bí mật ký HS256 (cần đổi khi triển khai production) |
| `JWT_EXPIRATION_SECONDS` | `28800` (8 giờ) | Thời hạn hiệu lực của JWT tính theo giây |
