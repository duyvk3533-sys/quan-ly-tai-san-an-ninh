-- Nang cap MOT LAN tu schema tai commit b8212d3.
-- Sao luu truoc khi chay. DDL MySQL co implicit commit; khong dung --force.
-- Khong chay script nay tren CSDL da khoi tao bang init.sql moi.
SET NAMES utf8mb4;
USE security_asset_db;

-- Kiem tra cac rang buoc moi TRUOC khi thay doi du lieu/bang.
CREATE TEMPORARY TABLE core_schema_preflight (
    invalid_rows INT NOT NULL,
    CONSTRAINT chk_core_schema_preflight CHECK (invalid_rows = 0)
);
INSERT INTO core_schema_preflight
SELECT COUNT(*)
FROM assets AS a
LEFT JOIN categories AS c ON c.name = a.category
WHERE a.category_id IS NULL AND c.id IS NULL
UNION ALL
SELECT COUNT(*) FROM users
WHERE is_active NOT IN (0, 1) OR CHAR_LENGTH(TRIM(username)) = 0
   OR CHAR_LENGTH(TRIM(full_name)) = 0 OR CHAR_LENGTH(TRIM(email)) = 0
   OR CHAR_LENGTH(TRIM(password_hash)) = 0 OR created_at IS NULL OR updated_at IS NULL
UNION ALL
SELECT COUNT(*) FROM categories
WHERE CHAR_LENGTH(TRIM(code)) = 0 OR CHAR_LENGTH(TRIM(name)) = 0
   OR created_at IS NULL OR updated_at IS NULL
UNION ALL
SELECT COUNT(*) FROM assets
WHERE CHAR_LENGTH(TRIM(asset_code)) = 0 OR CHAR_LENGTH(TRIM(name)) = 0
   OR created_at IS NULL OR updated_at IS NULL
UNION ALL
SELECT COUNT(*) FROM maintenances
WHERE cost < 0 OR CHAR_LENGTH(TRIM(maintenance_code)) = 0 OR CHAR_LENGTH(TRIM(title)) = 0
   OR (status = 'done' AND completed_date IS NULL)
   OR (status <> 'done' AND completed_date IS NOT NULL)
   OR created_at IS NULL OR updated_at IS NULL;
DROP TEMPORARY TABLE core_schema_preflight;

-- category_id la nguon chinh; chi doi chieu ten cho ban ghi chua co FK.
UPDATE assets AS a
JOIN categories AS c ON c.name = a.category
SET a.category_id = c.id
WHERE a.category_id IS NULL;

ALTER TABLE users
    ENGINE=InnoDB,
    MODIFY created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    MODIFY updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    ADD CONSTRAINT chk_users_identity CHECK (
        CHAR_LENGTH(TRIM(username)) > 0 AND CHAR_LENGTH(TRIM(full_name)) > 0
        AND CHAR_LENGTH(TRIM(email)) > 0 AND CHAR_LENGTH(TRIM(password_hash)) > 0
    ),
    ADD CONSTRAINT chk_users_active CHECK (is_active IN (0, 1));

ALTER TABLE categories
    ENGINE=InnoDB,
    ADD COLUMN maintenance_interval_days INT DEFAULT NULL AFTER description,
    MODIFY created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    MODIFY updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    ADD CONSTRAINT chk_categories_identity CHECK (
        CHAR_LENGTH(TRIM(code)) > 0 AND CHAR_LENGTH(TRIM(name)) > 0
    ),
    ADD CONSTRAINT chk_categories_interval CHECK (maintenance_interval_days > 0);

ALTER TABLE assets
    ENGINE=InnoDB,
    DROP FOREIGN KEY fk_assets_category,
    MODIFY category_id INT NOT NULL,
    DROP COLUMN category,
    ADD COLUMN manufacturer VARCHAR(150) DEFAULT NULL AFTER description,
    ADD COLUMN model VARCHAR(100) DEFAULT NULL AFTER manufacturer,
    ADD COLUMN supplier VARCHAR(150) DEFAULT NULL AFTER model,
    ADD COLUMN purchase_price DECIMAL(15, 2) DEFAULT NULL AFTER supplier,
    ADD COLUMN warranty_expiry_date DATE DEFAULT NULL AFTER purchase_price,
    MODIFY created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    MODIFY updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    ADD INDEX idx_assets_status (status),
    ADD INDEX idx_assets_serial (serial),
    ADD CONSTRAINT fk_assets_category_required FOREIGN KEY (category_id) REFERENCES categories(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT chk_assets_identity CHECK (
        CHAR_LENGTH(TRIM(asset_code)) > 0 AND CHAR_LENGTH(TRIM(name)) > 0
    ),
    ADD CONSTRAINT chk_assets_purchase_price CHECK (purchase_price >= 0),
    ADD CONSTRAINT chk_assets_warranty CHECK (warranty_expiry_date >= purchase_date);

ALTER TABLE maintenances
    ENGINE=InnoDB,
    DROP FOREIGN KEY fk_maintenances_asset,
    MODIFY cost DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    ADD COLUMN service_provider VARCHAR(150) DEFAULT NULL AFTER notes,
    ADD COLUMN result TEXT AFTER service_provider,
    MODIFY created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    MODIFY updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    ADD INDEX idx_maintenances_status_schedule (status, scheduled_date),
    ADD INDEX idx_maintenances_asset_schedule (asset_id, scheduled_date),
    ADD CONSTRAINT fk_maintenances_asset_history FOREIGN KEY (asset_id) REFERENCES assets(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT chk_maintenances_identity CHECK (
        CHAR_LENGTH(TRIM(maintenance_code)) > 0 AND CHAR_LENGTH(TRIM(title)) > 0
    ),
    ADD CONSTRAINT chk_maintenances_cost CHECK (cost >= 0),
    ADD CONSTRAINT chk_maintenances_completion CHECK (
        (status = 'done' AND completed_date IS NOT NULL)
        OR (status <> 'done' AND completed_date IS NULL)
    );

-- Chi thay 5 hash gia cua du lieu demo cu; giu nguyen mat khau da tuy chinh.
-- Mat khau demo: SecurityDemo2026! (chua co API dang nhap).
UPDATE users
SET password_hash = '$2b$12$hnXV18pl3wDJQ4lW2sC2pucAbgu.9Nobjsbjr0Ez77cv6/kvPs2wu'
WHERE password_hash IN (
    '$2b$10$demoHashAdminSecurityAsset2026',
    '$2b$10$demoHashTechNguyenA2026',
    '$2b$10$demoHashTechTranB2026',
    '$2b$10$demoHashTechLeC2026',
    '$2b$10$demoHashStaffGuard12026'
);
