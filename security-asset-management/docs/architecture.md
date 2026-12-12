# Kiến trúc hệ thống và triển khai

Hệ thống Quản lý Tài sản và Thiết bị An ninh dùng frontend React, backend Spring Boot và MySQL. Chi tiết API: [api-crud.md](api-crud.md).

## 1. Sơ đồ triển khai

```mermaid
flowchart TB
    Browser["Trình duyệt - React SPA :5173"]
    subgraph Runtime["Local hoặc Docker Compose"]
        Backend["Spring Boot 4 / Java 21 :5000<br/>backend/"]
        MySQL[("MySQL 8.0 :3306<br/>security_asset_db")]
        Volume["Docker volume mysql_data"]
        Init["database/init.sql<br/>chỉ chạy khi dữ liệu trống"]
    end
    Browser -->|"HTTP /api/categories, /api/assets, /api/maintenances, /api/qr"| Backend
    Backend -->|"JDBC / prepared statements"| MySQL
    Init -.-> MySQL
    MySQL --- Volume
```

Chạy local: Java/Maven cho backend, Node/Vite cho frontend và Docker cho MySQL. Chạy fullstack: Compose build backend và frontend. Cấu hình lấy từ biến môi trường hoặc file .env; CSDL đang có dùng migration theo tài liệu, backend không tự thay đổi schema.

## 2. Sơ đồ thành phần

```mermaid
flowchart LR
    Frontend["React / Axios<br/>CRUD /api/categories, /api/assets<br/>GET/POST /api/maintenances; QR"]
    subgraph SpringBoot["backend / com.securityasset"]
        Controllers["category/CategoryController<br/>asset/AssetController<br/>maintenance/MaintenanceController<br/>qr/QrCodeController / ScanController"]
        Validation["Request DTO / Bean Validation"]
        Services["CategoryService / AssetService / MaintenanceService<br/>transaction và kiểm tra tham chiếu"]
        Repositories["CategoryRepository / AssetRepository / MaintenanceRepository<br/>JdbcClient"]
        Errors["common/ApiExceptionHandler"]
        Cors["config/WebConfig / CORS"]
        Controllers --> Validation
        Controllers --> Services
        Services --> Repositories
        Controllers -.-> Errors
        Cors -.-> Controllers
    end
    DB[("MySQL<br/>users / categories / assets / maintenances")]
    Frontend --> Controllers
    Repositories --> DB
```

CRUD hiện có cho Category và Asset, có bộ lọc tài sản. Maintenance có API danh sách, chi tiết và tạo phiếu; User cung cấp dữ liệu tham chiếu. Module QR sinh ảnh theo ID hoặc mã tài sản và tra cứu nội dung mã. Dashboard, danh mục, tài sản, Scanner và Maintenance dùng API thật. Scanner dùng jsQR đọc pixel ảnh hoặc khung hình camera, sau đó lookup qua query. Axios dùng /api cùng origin qua Vite proxy; Docker đặt API_PROXY_TARGET=http://backend:5000. Dữ liệu lỗi/rỗng không được thay bằng mock.

---

## 3. Sơ đồ quan hệ dữ liệu (ERD - `security_asset_db`)

Từ điển thuộc tính, quy tắc nghiệp vụ và cách nâng cấp: [Thiết kế CSDL](database-schema.md).

```mermaid
erDiagram
    users |o--o{ assets : "assigned_user_id"
    categories ||--o{ assets : "category_id"
    assets ||--o{ maintenances : "asset_id"
    users |o--o{ maintenances : "technician_id"

    users {
        int id PK
        varchar username UK
        varchar full_name
        varchar email UK
        varchar password_hash
        enum role "admin / technician / staff"
        varchar department
        varchar phone
        boolean is_active
        timestamp created_at
        timestamp updated_at
    }

    categories {
        int id PK
        varchar code UK
        varchar name UK
        text description
        int maintenance_interval_days
        timestamp created_at
        timestamp updated_at
    }

    assets {
        int id PK
        varchar asset_code UK
        varchar name
        int category_id FK
        int assigned_user_id FK
        varchar location
        enum status "active / maintenance / broken"
        date purchase_date
        varchar warranty
        varchar serial
        text description
        varchar manufacturer
        varchar model
        varchar supplier
        decimal purchase_price
        date warranty_expiry_date
        timestamp created_at
        timestamp updated_at
    }

    maintenances {
        int id PK
        varchar maintenance_code UK
        int asset_id FK
        int technician_id FK
        varchar title
        enum maintenance_type "routine / repair / inspection / replacement"
        date scheduled_date
        date completed_date
        enum status "pending / in-progress / done"
        decimal cost
        text notes
        varchar service_provider
        text result
        timestamp created_at
        timestamp updated_at
    }
```
