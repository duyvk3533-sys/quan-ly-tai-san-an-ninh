# Kiến trúc hệ thống & Triển khai (Component / Deployment Architecture)

Tài liệu mô tả **Sơ đồ triển khai (Deployment Diagram)**, **Sơ đồ thành phần (Component Diagram)** và **Mô hình thực thể kết hợp (ERD)** cho hệ thống **Quản lý Tài sản và Thiết bị An ninh**.

---

## 1. Sơ đồ triển khai (Deployment Diagram)

Mô tả môi trường thực thi local gồm trình duyệt người dùng, tiến trình Node.js Backend và Docker Container MySQL 8.0 cùng volume lưu trữ bền vững.

```mermaid
flowchart TB
    subgraph ClientNode["<<device>> Client Browser (Trình duyệt người dùng)"]
        BrowserSPA["<<artifact>> React 18 SPA\n(Vite Dev :5173 / Static dist)"]
    end

    subgraph HostNode["<<device>> Local Host Machine (Windows / Linux)"]
        subgraph NodeRuntime["<<executionEnvironment>> Node.js v18+ Runtime"]
            ExpressServer["<<artifact>> Express.js REST API\n(backend/src/server.js)\nPort: 5000"]
            EnvFile["<<artifact>> backend/.env\n(PORT, DB_HOST, DB_USER, DB_PASS, DB_NAME)"]
        end

        subgraph DockerEngine["<<executionEnvironment>> Docker Engine / Docker Compose"]
            subgraph MysqlContainer["<<container>> security_asset_db (image: mysql:8.0)"]
                MySQLDaemon["<<database>> mysqld 8.0\nPort: 3306 (utf8mb4_unicode_ci)\nHealthcheck: SELECT 1 FROM maintenances"]
                InitMount["<<mount>> /docker-entrypoint-initdb.d/01-init.sql\n(:ro)"]
            end
            NamedVolume["<<volume>> mysql_data\n(/var/lib/mysql)"]
        end

        HostFiles["<<filesystem>> Repository Files\n- database/init.sql\n- database/backup.sh (mysqldump)"]
    end

    BrowserSPA -- "HTTP / JSON\nhttp://localhost:5000/api/*" --> ExpressServer
    EnvFile -. "dotenv.config()" .-> ExpressServer
    ExpressServer -- "TCP / MySQL Protocol\nlocalhost:3306 (mysql2 pool)" --> MySQLDaemon
    MySQLDaemon <-- "Persist Data" --> NamedVolume
    HostFiles -. "Bind Mount ./database/init.sql" .-> InitMount
    InitMount -. "Auto-run on empty volume" .-> MySQLDaemon
    HostFiles -. "docker exec mysqldump" .-> MySQLDaemon
```

---

## 2. Sơ đồ thành phần (Component Diagram)

Mô tả cấu trúc các module phần mềm bên trong Frontend, Backend và tầng Cơ sở dữ liệu.

```mermaid
flowchart LR
    subgraph Frontend["Frontend (React + Vite + React Router)"]
        AppShell["App.jsx\n(Sidebar, Topbar, Router)"]
        DashboardPage["Dashboard.jsx\n(Thống kê & Bảng tổng quan)"]
        AssetsPage["AssetsPage.jsx\n(CRUD, Tìm kiếm, Lọc tài sản)"]
        ScannerPage["ScannerPage.jsx\n(Camera / Upload QR)"]
        MaintenancePage["MaintenancePage.jsx\n(Nhật ký bảo trì)"]
        ApiClient["services/api.js\n(Axios baseURL :5000/api)"]

        AppShell --> DashboardPage
        AppShell --> AssetsPage
        AppShell --> ScannerPage
        AppShell --> MaintenancePage
        DashboardPage --> ApiClient
    end

    subgraph Backend["Backend (Node.js + Express)"]
        ServerEntry["src/server.js\n(CORS, express.json, /api/assets)"]
        AssetRoutes["routes/assetRoutes.js\n(GET /)"]
        AssetController["controllers/assetController.js\n(getAllAssets)"]
        DbPool["config/database.js\n(mysql2/promise Pool)"]

        ServerEntry --> AssetRoutes
        AssetRoutes --> AssetController
        AssetController --> DbPool
    end

    subgraph Database["MySQL Database (security_asset_db)"]
        UsersTbl[("users\n(Người dùng / Kỹ thuật viên)")]
        CategoriesTbl[("categories\n(Danh mục thiết bị)")]
        AssetsTbl[("assets\n(Thiết bị an ninh)")]
        MaintenancesTbl[("maintenances\n(Lịch & Nhật ký bảo trì)")]

        CategoriesTbl -- "1 : N" --> AssetsTbl
        UsersTbl -- "1 : N (assigned_user_id)" --> AssetsTbl
        AssetsTbl -- "1 : N" --> MaintenancesTbl
        UsersTbl -- "1 : N (technician_id)" --> MaintenancesTbl
    end

    ApiClient -- "REST GET /api/assets" --> ServerEntry
    DbPool -- "SQL Query (utf8mb4)" --> AssetsTbl
```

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
