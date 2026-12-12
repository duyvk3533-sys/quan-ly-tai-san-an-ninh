# API danh mục, tài sản, QR và bảo trì

Backend: `backend/`, Java 21, Spring Boot 4.0.10, Spring MVC và Spring JDBC. Luồng xử lý: Controller → Service → Repository → MySQL. Các model và request dùng Java record; SQL dùng tham số bind. Schema được quản lý bằng SQL hiện có, backend không tự chạy seed hoặc migration.

Spring JDBC cung cấp `JdbcClient` cho truy vấn và cập nhật có bind tham số: [Spring Framework](https://docs.spring.io/spring-framework/reference/data-access/jdbc/core.html). Cấu hình tên JSON được cung cấp qua `spring.jackson.property-naming-strategy`: [Spring Boot](https://docs.spring.io/spring-boot/4.0/appendix/application-properties/index.html).

## 1. Endpoint

Base URL mặc định: `http://localhost:5000/api`.

| Phương thức | Đường dẫn | Kết quả |
| --- | --- | --- |
| GET | /categories | 200, mảng danh mục |
| GET | /categories/{id} | 200, chi tiết danh mục |
| POST | /categories | 201, danh mục mới và header Location |
| PUT | /categories/{id} | 200, danh mục đã cập nhật |
| DELETE | /categories/{id} | 204, không có body |
| GET | /assets | 200, mảng tài sản |
| GET | /assets/{id} | 200, chi tiết tài sản |
| POST | /assets | 201, tài sản mới và header Location |
| PUT | /assets/{id} | 200, tài sản đã cập nhật |
| DELETE | /assets/{id} | 204, không có body |
| GET | /assets/{id}/qr | 200, ảnh QR PNG |
| GET | /scan/{assetCode} | 200, tra cứu tài sản theo nội dung QR |
| GET | /scan?assetCode=... | 200, hỗ trợ cả mã có ký tự đặc biệt |
| GET | /qr/{assetCode} | 200, ảnh QR theo mã tài sản |
| GET | /qr?assetCode=... | 200, ảnh QR hỗ trợ mã có ký tự đặc biệt |
| GET | /maintenances | 200, danh sách phiếu bảo trì |
| GET | /maintenances/{id} | 200, chi tiết phiếu |
| POST | /maintenances | 201, tạo phiếu và header Location |

ID là số nguyên dương. Chi tiết/cập nhật/xóa ID không tồn tại trả 404. Danh sách chưa phân trang; assets sắp xếp theo created_at giảm dần rồi id giảm dần; categories theo id tăng dần.

POST và PUT nhận `Content-Type: application/json`. PUT là cập nhật đầy đủ: phải gửi lại các trường bắt buộc; trường tùy chọn bỏ qua được ghi NULL, riêng status bỏ qua hoặc NULL trở về active. Không gửi id, category (tên hiển thị), qr_data, qr_code_url, created_at, updated_at hoặc trường không nằm trong request; trường JSON không xác định trả 400.

### Lọc danh sách tài sản

`GET /api/assets` hỗ trợ các query parameter tùy chọn:

| Tham số | Giá trị |
| --- | --- |
| category_id | ID danh mục, số nguyên dương |
| status | active, maintenance hoặc broken |

Truyền cả hai sẽ lọc theo điều kiện **AND**. Không truyền bộ lọc trả danh sách như trước, giữ thứ tự created_at giảm dần rồi id giảm dần và các trường QR. Danh mục không tồn tại trả mảng rỗng, tham số sai trả 400. Bỏ tham số status khi muốn xem mọi trạng thái. category_id để trống được hiểu là không lọc danh mục; status để trống trả 400.

```text
GET /api/assets?category_id=1
GET /api/assets?status=maintenance
GET /api/assets?category_id=1&status=active
```

PUT /assets/{id} tiếp tục là cập nhật đầy đủ: các trường tùy chọn bỏ qua được ghi NULL, status mặc định active. Đổi danh mục/trạng thái được phản ánh ngay ở danh sách lọc và API scan; đổi asset_code cập nhật dữ liệu QR. Mã trùng trả 409 và không ghi đè bản ghi. DELETE thành công trả 204; tài sản có phiếu bảo trì trả 409 để giữ lịch sử.

## 2. Danh mục

Request:

```json
{
  "code": "DEMO",
  "name": "Thiết bị thử nghiệm",
  "description": "Nhóm thiết bị phục vụ kiểm thử",
  "maintenance_interval_days": 90
}
```

- code và name bắt buộc, không rỗng sau khi loại dấu cách đầu/cuối; giới hạn tương ứng 50 và 100 ký tự.
- description tùy chọn, tối đa 16000 ký tự.
- maintenance_interval_days tùy chọn; khi có phải là số nguyên dương.
- code và name duy nhất theo collation MySQL: không phân biệt hoa/thường và dấu.
- Response gồm các trường request cùng id, created_at và updated_at.

## 3. Tài sản

Request:

```json
{
  "asset_code": "DEMO-001",
  "name": "Camera thử nghiệm",
  "category_id": 1,
  "assigned_user_id": null,
  "location": "Phòng kiểm thử",
  "status": "active",
  "purchase_date": "2026-11-28",
  "warranty": "24 tháng",
  "serial": "DEMO-SERIAL-001",
  "description": "Thiết bị minh họa",
  "manufacturer": "Hãng mẫu",
  "model": "CAM-DEMO",
  "supplier": "Nhà cung cấp mẫu",
  "purchase_price": 2500000.00,
  "warranty_expiry_date": "2028-11-28"
}
```

- asset_code, name và category_id bắt buộc; mã tối đa 50 ký tự, tên tối đa 255 ký tự.
- category_id phải tồn tại. assigned_user_id tùy chọn; nếu có phải là ID người dùng tồn tại, không giới hạn vai trò technician.
- status nhận active, maintenance, broken; mặc định active.
- location tối đa 255; warranty/serial/model tối đa 100; manufacturer/supplier tối đa 150; description tối đa 16000 ký tự.
- purchase_price tùy chọn, không âm, tối đa 13 chữ số nguyên và 2 chữ số thập phân, đơn vị VND.
- Ngày dùng YYYY-MM-DD. Nếu biết cả hai ngày, warranty_expiry_date không trước purchase_date.
- asset_code duy nhất. Serial có thể trùng.
- Response thêm id, category (tên danh mục hiện tại), qr_data, qr_code_url, created_at và updated_at. Thời gian trả ISO-8601 theo UTC.
- GET /assets giữ mảng JSON trực tiếp, snake_case và giá trị status mà Dashboard đang sử dụng.

## 4. Tra cứu và sinh dữ liệu QR tự động

Mọi response tài sản (kể cả tài sản mẫu đã có) tự có:

```json
{
  "id": 1,
  "asset_code": "CAM-001",
  "qr_data": "CAM-001",
  "qr_code_url": "/api/assets/1/qr"
}
```

- Nội dung QR là mã tài sản chuẩn đang lưu trong MySQL. Không cần nhập qr_data khi tạo tài sản; hai trường QR chỉ dùng cho response.
- Không lưu thêm cột hoặc file ảnh trùng với asset_code; ảnh được tạo trực tiếp từ mã hiện tại bằng [ZXing QRCodeWriter](https://zxing.github.io/zxing/apidocs/com/google/zxing/qrcode/QRCodeWriter.html) và Java ImageIO.
- `GET /api/assets/{id}/qr`, `GET /api/qr/{assetCode}` và `GET /api/qr?assetCode=...` trả ảnh PNG 320×320, UTF-8, có vùng trắng quanh mã và mức sửa lỗi M. Header `Cache-Control: no-store` bảo đảm URL ảnh giữ nguyên theo ID nhưng nội dung phản ánh mã hiện tại.
- `qr_code_url` là đường dẫn tương đối của API. Client gọi backend trực tiếp ghép với origin backend; giao diện hiện tại dùng Vite proxy /api nên có thể lấy ảnh cùng origin frontend. Cấu hình VITE_API_BASE_URL khi dùng API riêng.
- Giải mã ảnh để nhận asset_code rồi gọi `GET /api/scan/CAM-001`. Endpoint `GET /scan/CAM-001` ngoài tiền tố /api cũng được hỗ trợ.
- Với mã có dấu cách, tiếng Việt hoặc ký tự đặc biệt, nên dùng `GET /api/scan?assetCode=...` và để HTTP client encode giá trị query. Alias `GET /scan?assetCode=...` cũng được hỗ trợ. Cách này giữ nguyên mã có dấu `/`, không phụ thuộc việc server chấp nhận slash trong path.
- Lookup dùng truy vấn có bind tham số, theo collation MySQL. Nếu quét cam-001, tài sản trả về vẫn có mã chuẩn CAM-001.
- Mã trống hoặc quá 50 ký tự trả 400; mã không tồn tại trả 404. Các lỗi từ endpoint PNG vẫn trả JSON ngay cả khi client gửi `Accept: image/png`.
- Nếu sửa asset_code, dữ liệu và ảnh QR chuyển sang mã mới; tem đã in bằng mã cũ cần được in lại. Nếu xóa tài sản, tra cứu mã và lấy ảnh QR của tài sản đó trả 404.

Ví dụ PowerShell:

```powershell
Invoke-RestMethod -Uri 'http://localhost:5000/api/scan/CAM-001'
Invoke-RestMethod -Uri 'http://localhost:5000/scan/CAM-001'
Invoke-WebRequest -Uri 'http://localhost:5000/api/assets/1/qr' -OutFile 'CAM-001-qr.png'
Invoke-WebRequest -Uri 'http://localhost:5000/api/qr/CAM-001' -OutFile 'CAM-001-qr-by-code.png'
```

Frontend Axios sau khi giải mã ảnh có thể dùng:

```javascript
api.get('/scan', { params: { assetCode: decodedText } });
```

Trang Scanner đọc nội dung ảnh QR bằng jsQR, hỗ trợ ảnh tải lên, khung hình camera và nhập mã thủ công. Kết quả được tra cứu qua GET /api/scan?assetCode=...; không suy đoán từ tên file. Camera cần HTTPS hoặc localhost và quyền truy cập.

## 5. Lỗi và quan hệ dữ liệu

| HTTP | Tình huống |
| --- | --- |
| 400 | JSON sai/không có body, trường không xác định, validation sai, ID tham chiếu không tồn tại |
| 404 | Không tìm thấy tài nguyên |
| 405 | Phương thức HTTP không được hỗ trợ |
| 409 | Trùng mã/tên, xóa dữ liệu đang được tham chiếu hoặc xung đột FK khi ghi |
| 503 | Không truy cập được CSDL |
| 500 | Lỗi máy chủ ngoài dự kiến |

Lỗi có cấu trúc thống nhất; lỗi validation theo trường nằm trong errors:

```json
{
  "timestamp": "2026-11-28T00:00:00Z",
  "status": 400,
  "message": "Dữ liệu không hợp lệ.",
  "path": "/api/assets",
  "errors": {
    "asset_code": "must not be blank"
  }
}
```

Không trả SQL hoặc stack trace trong response.

Danh mục đang có tài sản không được xóa (409). Tài sản đã có nhật ký bảo trì không được xóa (409), giữ lịch sử. Các kiểm tra FK/UNIQUE vẫn do MySQL đảm bảo khi có nhiều yêu cầu đồng thời.

## 6. Cấu hình và chạy thử

Ứng dụng đọc `.env` tại thư mục đang chạy và `.env` ở thư mục cha; biến môi trường hệ điều hành được ưu tiên hơn file. Các biến hỗ trợ:

| Biến | Mặc định |
| --- | --- |
| PORT | 5000 |
| DB_HOST | localhost |
| DB_PORT | MYSQL_PORT hoặc 3306 |
| DB_NAME | MYSQL_DATABASE hoặc security_asset_db |
| DB_USER | root |
| DB_PASS | MYSQL_ROOT_PASSWORD hoặc rootpassword |
| CORS_ALLOWED_ORIGINS | http://localhost:5173,http://127.0.0.1:5173 |

CORS áp dụng /api/**, /scan và /scan/**, hỗ trợ GET/POST/PUT/DELETE cùng OPTIONS. Chưa triển khai đăng nhập/phân quyền hoặc endpoint User. API Maintenance hỗ trợ GET/POST; xem [hợp đồng Maintenance](maintenance-api.md). Các trang danh mục và tài sản đã gọi CRUD qua API thật; trang bảo trì dùng GET/POST. Form sửa tài sản gửi đầy đủ trường để giữ thông tin đang có, gồm assigned_user_id.

Ví dụ PowerShell tạo danh mục rồi tạo tài sản thuộc danh mục đó:

```powershell
$api = 'http://localhost:5000/api'
$categoryBody = @{
    code = 'DEMO'
    name = 'Thiết bị thử nghiệm'
    maintenance_interval_days = 90
} | ConvertTo-Json

$category = Invoke-RestMethod -Method Post -Uri "$api/categories" -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($categoryBody))

$assetBody = @{
    asset_code = 'DEMO-001'
    name = 'Camera thử nghiệm'
    category_id = $category.id
} | ConvertTo-Json

$asset = Invoke-RestMethod -Method Post -Uri "$api/assets" -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($assetBody))
Invoke-RestMethod -Uri "$api/assets/$($asset.id)"
```

## 7. Kiểm tra tích hợp

Từ security-asset-management:

```powershell
python backend/scripts/verify_api.py
```

Script kiểm tra CRUD, bộ lọc, QR và Maintenance. Nó build JAR, tạo MySQL 8.0 tạm trên cổng ngẫu nhiên tại 127.0.0.1, chạy Spring Boot trên cổng riêng và kiểm tra HTTP thật. Nó dùng database/init.sql để khởi tạo đúng schema, không dùng CSDL/volume dự án, và tự dừng tiến trình Java cùng container thử nghiệm. Các ảnh QR nhận qua HTTP được giải mã lại bằng helper Java `backend/scripts/DecodeQr.java` để kiểm tra nội dung thực tế; script không cần thêm thư viện Python.

Có thể dùng `--skip-build` để kiểm tra JAR đã build khi chỉ sửa script kiểm tra.

## 8. Nhánh và Pull Request

Nhánh cá nhân của Tường là `feature/tuong`, chứa cả phần thiết kế CSDL và API Spring Boot.

Tiếp tục dùng cùng nhánh này cho các nhiệm vụ tiếp theo; không cần tạo tên nhánh mới cho mỗi lần commit hoặc push. Khi gửi Pull Request, chọn base là `develop` và compare là `feature/tuong`.

Nếu PR từ nhánh này đang mở, các commit mới đẩy lên sẽ được thêm vào PR đó. Chỉ merge vào `develop` khi nhóm đã thống nhất.
