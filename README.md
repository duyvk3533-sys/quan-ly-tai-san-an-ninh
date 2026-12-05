# Hệ thống Quản lý Tài sản và Thiết bị An ninh (`quan-ly-tai-san-an-ninh`)

Ứng dụng web quản lý vòng đời tài sản và thiết bị an ninh (camera giám sát, thiết bị kiểm soát truy cập, cảm biến, thiết bị mạng, thiết bị an ninh), hỗ trợ sinh/quét mã QR Code và quản lý lịch sử bảo trì.

---

## Công nghệ sử dụng

| Thành phần | Công nghệ |
| --- | --- |
| **Backend** | Java 21, Spring Boot 4.0.10, Maven, Spring MVC, Spring JDBC, Bean Validation, ZXing (sinh ảnh QR) |
| **Frontend** | React 18, Vite 5, React Router DOM 6, Axios, Tailwind CSS 3 |
| **Cơ sở dữ liệu** | MySQL 8.0 (`InnoDB`, `utf8mb4`), 4 bảng cốt lõi: `users`, `categories`, `assets`, `maintenances` |
| **Triển khai** | Docker & Docker Compose (`--profile fullstack`, `--profile tools`) |

---

## Cấu trúc thư mục

```text
quan-ly-tai-san-an-ninh/
├── README.md
└── security-asset-management/
    ├── docker-compose.yml              # MySQL 8.0, Backend Spring Boot, Frontend Vite, phpMyAdmin
    ├── .env.example
    ├── database/
    │   ├── init.sql                    # Schema 4 bảng + dữ liệu mẫu (15 thiết bị, 6 phiếu bảo trì)
    │   ├── migrations/                 # Migration nâng cấp từ schema cũ
    │   └── backup.sh                   # Script sao lưu MySQL bằng mysqldump
    ├── backend/                        # Spring Boot API (cổng 5000)
    │   ├── pom.xml
    │   ├── Dockerfile
    │   └── src/main/java/com/securityasset/
    │       ├── asset/                  # CRUD tài sản & lọc theo danh mục/trạng thái
    │       ├── category/               # CRUD danh mục
    │       ├── qr/                     # Sinh ảnh QR PNG (ZXing) & tra cứu /api/scan
    │       └── maintenance/            # API lịch & nhật ký bảo trì
    ├── frontend/                       # React/Vite (cổng 5173)
    ├── docs/                           # Tài liệu kiến trúc, CSDL, API, quy trình Git & Test Cases
    └── tests/regression/               # Bộ Regression Test tự động (PowerShell + ZXing)
```

---

## Hướng dẫn khởi chạy nhanh bằng Docker

```powershell
cd security-asset-management
Copy-Item .env.example .env
docker compose --profile fullstack up -d --build
```

- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:5000/api`
- **MySQL:** `localhost:3306` (`security_asset_db`)

---

## API chính

- **Danh mục:** `GET/POST /api/categories`, `GET/PUT/DELETE /api/categories/{id}`
- **Tài sản & Bộ lọc:** `GET /api/assets?category_id=...&status=...`, `POST /api/assets`, `GET/PUT/DELETE /api/assets/{id}`
- **QR Code & Quét mã:** `GET /api/assets/{id}/qr`, `GET /api/qr/{assetCode}`, `GET /api/scan/{assetCode}`, `GET /api/scan?assetCode=...`
- **Bảo trì:** `GET /api/maintenances?asset_id=...&status=...`, `GET /api/maintenances/{id}`, `POST /api/maintenances`

---

## Kiểm thử & Tài liệu chi tiết

Chạy bộ Regression Test tự động (50 Test Cases, bao gồm giải mã ảnh QR thật bằng ZXing):

```powershell
cd security-asset-management
powershell -ExecutionPolicy Bypass -File tests\regression\regression_test.ps1
```

Xem chi tiết trong thư mục `security-asset-management/docs/`:
- [Kiến trúc & ERD](security-asset-management/docs/architecture.md)
- [Thiết kế CSDL 4 bảng](security-asset-management/docs/database-schema.md)
- [Tài liệu API CRUD & QR](security-asset-management/docs/api-crud.md)
- [Tài liệu API Bảo trì](security-asset-management/docs/maintenance-api.md)
- [Bộ Test Cases & Regression Test](security-asset-management/docs/test-cases.md)
- [Quy trình Git & Pull Request](security-asset-management/docs/git-workflow.md)
