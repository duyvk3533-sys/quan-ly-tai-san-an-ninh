# Thiết kế sơ bộ cơ sở dữ liệu

Đề tài: **Hệ thống Quản lý Tài sản và Thiết bị An ninh**. Phạm vi gồm đúng 4 bảng cốt lõi: `User → users`, `Category → categories`, `Asset → assets`, `Maintenance → maintenances`.

Schema thực thi: [database/init.sql](../database/init.sql). Sơ đồ ERD: [architecture.md](architecture.md#3-sơ-đồ-quan-hệ-dữ-liệu-erd---security_asset_db).

## 1. Quy ước chung

- CSDL `security_asset_db`, MySQL **8.0.16 trở lên**, engine `InnoDB`, charset `utf8mb4`, collation `utf8mb4_unicode_ci`.
- MySQL bắt đầu thực thi các ràng buộc `CHECK` từ 8.0.16: [MySQL Reference Manual](https://dev.mysql.com/doc/refman/8.0/en/create-table-check-constraints.html).
- Mỗi bảng có `id INT AUTO_INCREMENT` làm khóa chính. Các FK dùng cùng kiểu `INT`.
- `created_at`, `updated_at` là `TIMESTAMP NOT NULL`, mặc định thời điểm hiện tại; `updated_at` tự đổi khi cập nhật bản ghi.
- `NULL` biểu thị thông tin chưa biết/chưa phân công. Giá mua chưa biết là `NULL`; chi phí bảo trì chưa ghi nhận mặc định `0.00`.
- Giá mua và chi phí dùng `DECIMAL(15,2)`, đơn vị VND trong phạm vi thiết kế này.
- Các mã, tên bắt buộc và thông tin định danh người dùng không được rỗng hoặc chỉ chứa dấu cách thường. Các cột `UNIQUE` so sánh theo collation, không phân biệt hoa/thường và dấu.

## 2. User — bảng `users`

Quản lý tài khoản, vai trò và người được giao tài sản/thực hiện bảo trì.

| Thuộc tính | Kiểu | Bắt buộc / mặc định | Ý nghĩa và ràng buộc |
| --- | --- | --- | --- |
| id | INT | Có, tự tăng | PK |
| username | VARCHAR(50) | Có | Tên đăng nhập, UNIQUE, không rỗng |
| full_name | VARCHAR(150) | Có | Họ tên, không rỗng |
| email | VARCHAR(150) | Có | Email, UNIQUE, không rỗng |
| password_hash | VARCHAR(255) | Có | Hash mật khẩu, không lưu mật khẩu thuần; không rỗng |
| role | ENUM | Có, staff | admin: quản trị; technician: kỹ thuật viên; staff: nhân viên |
| department | VARCHAR(100) | Không, NULL | Đơn vị/phòng ban |
| phone | VARCHAR(20) | Không, NULL | Số điện thoại; dùng chuỗi để giữ số 0 và dấu + |
| is_active | BOOLEAN | Có, TRUE | Chỉ nhận 0 hoặc 1 |
| created_at | TIMESTAMP | Có, thời điểm tạo | Ngày tạo |
| updated_at | TIMESTAMP | Có, tự cập nhật | Ngày sửa gần nhất |

Email đúng định dạng, kiểm tra mật khẩu và phân quyền được thực hiện ở tầng ứng dụng. Schema chưa triển khai chức năng đăng nhập.

## 3. Category — bảng `categories`

Phân loại camera, kiểm soát ra vào, cảm biến, mạng, cảnh báo, đầu ghi hình, bộ lưu điện và thiết bị báo cháy. Xem [danh mục thiết bị](device-catalog.md).

| Thuộc tính | Kiểu | Bắt buộc / mặc định | Ý nghĩa và ràng buộc |
| --- | --- | --- | --- |
| id | INT | Có, tự tăng | PK |
| code | VARCHAR(50) | Có | Mã danh mục, UNIQUE, không rỗng; ví dụ CAM |
| name | VARCHAR(100) | Có | Tên danh mục, UNIQUE, không rỗng |
| description | TEXT | Không, NULL | Mô tả nhóm thiết bị |
| maintenance_interval_days | INT | Không, NULL | Chu kỳ bảo trì gợi ý theo ngày, phải > 0 khi có giá trị |
| created_at | TIMESTAMP | Có, thời điểm tạo | Ngày tạo |
| updated_at | TIMESTAMP | Có, tự cập nhật | Ngày sửa gần nhất |

Chu kỳ chỉ là cấu hình gợi ý; chưa tự động sinh lịch bảo trì.

## 4. Asset — bảng `assets`

Quản lý từng thiết bị vật lý, vị trí sử dụng, tình trạng, mua sắm và bảo hành.

| Thuộc tính | Kiểu | Bắt buộc / mặc định | Ý nghĩa và ràng buộc |
| --- | --- | --- | --- |
| id | INT | Có, tự tăng | PK |
| asset_code | VARCHAR(50) | Có | Mã quản lý/giá trị dùng cho QR, UNIQUE, không rỗng |
| name | VARCHAR(255) | Có | Tên thiết bị, không rỗng |
| category_id | INT | Có | FK → categories.id, mỗi tài sản thuộc đúng một danh mục |
| assigned_user_id | INT | Không, NULL | FK → users.id; chưa có người phụ trách thì NULL |
| location | VARCHAR(255) | Không, NULL | Vị trí lắp đặt/sử dụng |
| status | ENUM | Có, active | active: hoạt động; maintenance: bảo trì; broken: hỏng |
| purchase_date | DATE | Không, NULL | Ngày mua |
| warranty | VARCHAR(100) | Không, NULL | Nhãn bảo hành để hiển thị, ví dụ 24 tháng |
| serial | VARCHAR(100) | Không, NULL | Serial của nhà sản xuất; có index, không giả định duy nhất toàn hệ thống |
| description | TEXT | Không, NULL | Mô tả/đặc tính kỹ thuật |
| manufacturer | VARCHAR(150) | Không, NULL | Hãng sản xuất |
| model | VARCHAR(100) | Không, NULL | Model thiết bị |
| supplier | VARCHAR(150) | Không, NULL | Nhà cung cấp |
| purchase_price | DECIMAL(15,2) | Không, NULL | Giá mua VND, không âm |
| warranty_expiry_date | DATE | Không, NULL | Ngày hết bảo hành, không trước purchase_date nếu biết cả hai ngày |
| created_at | TIMESTAMP | Có, thời điểm tạo | Ngày tạo |
| updated_at | TIMESTAMP | Có, tự cập nhật | Ngày sửa gần nhất |

Tên danh mục lấy từ `categories.name`, không lưu lặp trong `assets`. API `GET /api/assets` JOIN danh mục và trả `category` như trước để giao diện vẫn đọc được tên. Hạn bảo hành dùng cột DATE cho truy vấn; `warranty` giữ nhãn hiển thị hiện có.

## 5. Maintenance — bảng `maintenances`

Mỗi bản ghi là một công việc/lần bảo trì hoặc sửa chữa cho một tài sản.

| Thuộc tính | Kiểu | Bắt buộc / mặc định | Ý nghĩa và ràng buộc |
| --- | --- | --- | --- |
| id | INT | Có, tự tăng | PK |
| maintenance_code | VARCHAR(50) | Có | Mã phiếu, UNIQUE, không rỗng |
| asset_id | INT | Có | FK → assets.id |
| technician_id | INT | Không, NULL | FK → users.id; cho phép chưa phân công |
| title | VARCHAR(255) | Có | Tiêu đề công việc, không rỗng |
| maintenance_type | ENUM | Có, routine | routine: định kỳ; repair: sửa chữa; inspection: kiểm tra; replacement: thay thế |
| scheduled_date | DATE | Có | Ngày dự kiến |
| completed_date | DATE | Không, NULL | Bắt buộc có khi status=done; các trạng thái khác phải NULL |
| status | ENUM | Có, pending | pending: chờ xử lý; in-progress: đang xử lý; done: hoàn tất |
| cost | DECIMAL(15,2) | Có, 0.00 | Chi phí VND, không âm |
| notes | TEXT | Không, NULL | Nội dung, ghi chú công việc |
| service_provider | VARCHAR(150) | Không, NULL | Đội nội bộ/đơn vị cung cấp dịch vụ |
| result | TEXT | Không, NULL | Kết quả xử lý, linh kiện thay thế, nhận xét |
| created_at | TIMESTAMP | Có, thời điểm tạo | Ngày tạo |
| updated_at | TIMESTAMP | Có, tự cập nhật | Ngày sửa gần nhất |

Cho phép hoàn thành sớm hơn lịch dự kiến. Khi hoàn tất, ứng dụng cập nhật `status='done'` và `completed_date` trong cùng câu lệnh. Ứng dụng cần kiểm tra người được phân công có vai trò phù hợp và đang hoạt động; FK chỉ xác nhận người dùng tồn tại. Trạng thái tài sản và trạng thái từng phiếu bảo trì được quản lý riêng, chưa có trigger tự đồng bộ.

## 6. Quan hệ, xóa dữ liệu và chỉ mục

| Quan hệ | Số lượng | Khi xóa bản ghi cha |
| --- | --- | --- |
| categories → assets | Một danh mục có 0..N tài sản; mỗi tài sản có 1 danh mục | RESTRICT: phải chuyển tài sản sang danh mục khác trước |
| users → assets | Một người có 0..N tài sản; mỗi tài sản có 0..1 người phụ trách | SET NULL: giữ tài sản, bỏ phân công |
| assets → maintenances | Một tài sản có 0..N phiếu; mỗi phiếu thuộc 1 tài sản | RESTRICT: bảo vệ lịch sử bảo trì |
| users → maintenances | Một người có 0..N phiếu; mỗi phiếu có 0..1 kỹ thuật viên | SET NULL: giữ phiếu, bỏ phân công |

Tất cả FK dùng `ON UPDATE CASCADE`. Ưu tiên vô hiệu hóa người dùng bằng `is_active=FALSE` khi cần giữ liên kết lịch sử.

Ngoài PK/UNIQUE và index cho FK do InnoDB tạo, có `assets(status)`, `assets(serial)`, `maintenances(status, scheduled_date)`, `maintenances(asset_id, scheduled_date)` để phục vụ lọc trạng thái, tìm serial, theo dõi lịch và lịch sử từng tài sản.

## 7. Dữ liệu mẫu và cách áp dụng

`init.sql` tạo 5 người dùng, 8 danh mục, 15 tài sản và 6 phiếu bảo trì. Tên hãng/model, nhà cung cấp và giá là dữ liệu minh họa. Các tài khoản demo có hash bcrypt hợp lệ của mật khẩu `SecurityDemo2026!`; dữ liệu này phục vụ phát triển, chưa có API đăng nhập.

### CSDL mới

Từ thư mục `security-asset-management`:

```powershell
docker compose up -d mysql
```

Docker chỉ chạy `init.sql` khi khởi tạo thư mục dữ liệu trống. File này chứa seed upsert, không phải script migration cho CSDL đang sử dụng.

### CSDL đã có schema cũ

Dùng [001_complete_core_schema.sql](../database/migrations/001_complete_core_schema.sql) **một lần** cho schema tại commit `b8212d3`. Không chạy migration này sau khi đã dùng `init.sql` mới.

1. Sao lưu CSDL và tạm dừng ghi từ ứng dụng.
2. Kiểm tra dữ liệu cũ: các trường bắt buộc không rỗng, `is_active` nhận 0/1, `cost >= 0`, trạng thái hoàn tất khớp ngày hoàn tất, timestamps không NULL.
3. Nếu `assets.category_id` đang NULL, migration đối chiếu `assets.category` với `categories.name`. Nếu không tìm được, hoặc dữ liệu ở bước 2 không hợp lệ, script dừng trước khi thay đổi dữ liệu/bảng; sửa dữ liệu rồi chạy lại.
4. Khi đã có category_id, đây là nguồn chính; nhãn cũ có thể khác tên danh mục hiện tại. Sau nâng cấp tên được lấy từ categories.
5. Chạy script dưới đây, không bật tùy chọn `--force`. DDL MySQL có implicit commit: nếu lỗi giữa chừng, kiểm tra bước đã chạy trước khi xử lý tiếp; không chạy lại toàn bộ một cách tự động.

```powershell
docker compose cp database/migrations/001_complete_core_schema.sql mysql:/tmp/001_complete_core_schema.sql
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot < /tmp/001_complete_core_schema.sql'
```

Migration giữ các bản ghi hiện có, bổ sung thuộc tính mới với NULL, chuẩn hóa FK danh mục và bảo vệ lịch sử bảo trì. Chỉ các hash giả của 5 tài khoản demo cũ được thay; hash đã tùy chỉnh được giữ lại. Không cần xóa Docker volume hoặc chạy lại seed.

### CSDL hiện tại cần bổ sung danh mục thiết bị

[Danh mục thiết bị](device-catalog.md) bổ sung REC (đầu ghi hình), UPS (bộ lưu điện) và FIRE (thiết bị báo cháy). Bản đề G1.10 gốc chưa có trong repository, nên đây là danh mục đề xuất cần nhóm đối chiếu. Các chu kỳ bảo trì là gợi ý, chưa tự sinh lịch.

Nếu CSDL đã có schema cốt lõi hiện tại, chạy migration [002_expand_security_categories.sql](../database/migrations/002_expand_security_categories.sql):

```powershell
docker compose cp database/migrations/002_expand_security_categories.sql mysql:/tmp/002_expand_security_categories.sql
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot < /tmp/002_expand_security_categories.sql'
```

Với schema cũ ở commit b8212d3, chạy migration 001 trước rồi 002. Migration 002 chỉ thêm danh mục còn thiếu trong transaction, có thể chạy lại và giữ nguyên bản ghi trùng mã hoặc tên, kể cả mô tả và chu kỳ đã tùy chỉnh. Nó không đổi phân loại của tài sản đang dùng, không tạo thêm tài sản mẫu và không sửa phiếu bảo trì. Các nhóm mới có thể được chọn khi tạo/sửa tài sản.

## 8. Kiểm tra tự động

Cần Python 3 và Docker Desktop đang chạy:

```powershell
python database/tests/verify_schema.py
```

Script dùng container MySQL 8.0 tạm, không mở cổng và không gắn volume dữ liệu của dự án. Nó kiểm tra khởi tạo mới, ràng buộc nghiệp vụ, API JOIN danh mục, nâng cấp từ fixture schema cũ, bổ sung danh mục, chạy lại migration và việc giữ dữ liệu tùy chỉnh khi trùng mã hoặc tên. Container được xóa sau khi chạy.
