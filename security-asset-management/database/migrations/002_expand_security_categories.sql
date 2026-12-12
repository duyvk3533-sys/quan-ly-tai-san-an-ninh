-- Bo sung danh muc thiet bi an ninh; khong thay doi phan loai tai san hien co.
-- Dung sau schema cot loi (init.sql moi hoac migration 001).
-- Co the chay lai: trung code HOAC name thi giu nguyen ban ghi hien co.
SET NAMES utf8mb4;
USE security_asset_db;

START TRANSACTION;
INSERT INTO categories (code, name, description, maintenance_interval_days)
SELECT proposed.code, proposed.name, proposed.description, proposed.maintenance_interval_days
FROM (
    SELECT 'REC' AS code, 'Đầu ghi hình' AS name,
           'Đầu ghi DVR/NVR và thiết bị lưu trữ video chuyên dụng cho hệ thống giám sát.' AS description,
           180 AS maintenance_interval_days
    UNION ALL
    SELECT 'UPS', 'Bộ lưu điện',
           'Bộ lưu điện UPS và nguồn dự phòng phục vụ camera, đầu ghi, kiểm soát ra vào.', 90
    UNION ALL
    SELECT 'FIRE', 'Thiết bị báo cháy',
           'Tủ trung tâm, nút nhấn khẩn và thiết bị báo cháy chuyên dụng trong hệ thống an ninh.', 30
) AS proposed
WHERE NOT EXISTS (
    SELECT 1 FROM categories AS existing
    WHERE existing.code = proposed.code OR existing.name = proposed.name
);
COMMIT;
