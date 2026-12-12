# Danh mục thiết bị an ninh

Danh mục dưới đây là đề xuất cho hệ thống Quản lý Tài sản và Thiết bị An ninh. Repository chưa có bản đề G1.10 gốc; cần nhóm đối chiếu phạm vi và xác nhận trước khi coi đây là danh mục đã chốt theo đề. Chu kỳ bảo trì là giá trị gợi ý phục vụ phần mềm, cần điều chỉnh theo hướng dẫn của nhà sản xuất và quy trình đơn vị.

## Các nhóm thiết bị

| Mã | Tên danh mục | Phạm vi | Chu kỳ gợi ý (ngày) |
| --- | --- | --- | --- |
| CAM | Camera | Camera CCTV/IP/PTZ, camera trong nhà và ngoài trời | 90 |
| ACC | Access Control | Đầu đọc thẻ, sinh trắc học, cổng barrier, thiết bị kiểm soát ra vào | 90 |
| SEN | Sensor | Cảm biến chuyển động, mở cửa, khói và môi trường đang quản lý | 30 |
| NET | Network | Hạ tầng mạng, switch PoE; giữ các đầu ghi/UPS đã phân loại trước đây | 180 |
| SEC | Security | Tủ báo động chống xâm nhập, còi và đèn cảnh báo an ninh | 90 |
| REC | Đầu ghi hình | DVR/NVR và lưu trữ video chuyên dụng | 180 |
| UPS | Bộ lưu điện | UPS và nguồn dự phòng cho hệ thống an ninh | 90 |
| FIRE | Thiết bị báo cháy | Tủ trung tâm báo cháy, nút nhấn khẩn và thiết bị báo cháy chuyên dụng | 30 |

Ba nhóm REC, UPS và FIRE được bổ sung để lựa chọn khi tạo hoặc sửa tài sản. Năm mã cũ giữ nguyên. Dữ liệu khởi tạo mới gồm 8 danh mục, 15 tài sản, 6 phiếu bảo trì và 5 người dùng.

Danh mục SEN vẫn giữ các cảm biến đã quản lý, gồm cảm biến khói. Khi nhóm muốn tổ chức lại theo FIRE, chuyển từng tài sản qua API sửa tài sản sau khi rà soát; migration không tự chuyển nhóm. Tương tự, NET-012 và NET-013 giữ nguyên danh mục NET để tránh thay đổi phân loại dữ liệu hiện có chỉ dựa trên mã demo.

## Áp dụng cho CSDL đang sử dụng

Migration [002_expand_security_categories.sql](../database/migrations/002_expand_security_categories.sql) chỉ bổ sung danh mục còn thiếu. Nó không sửa bảng, không đổi mã tài sản và không cập nhật phiếu bảo trì.

Nếu đang dùng schema rất cũ ở commit b8212d3, cần nâng cấp bằng migration 001 theo [hướng dẫn schema](database-schema.md) trước. Với schema hiện tại, chỉ chạy migration 002.

Từ thư mục security-asset-management, sau khi MySQL đã chạy:

```powershell
docker compose cp database/migrations/002_expand_security_categories.sql mysql:/tmp/002_expand_security_categories.sql
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot < /tmp/002_expand_security_categories.sql'
```

Migration dùng transaction và có thể chạy lại. Khi code hoặc name đã tồn tại theo collation MySQL, bản ghi hiện có được giữ nguyên; không đổi tên, mô tả hoặc chu kỳ đã tùy chỉnh, không tạo danh mục trùng. Vì vậy số danh mục của CSDL tùy chỉnh có thể khác 8. Nếu trùng tên nhưng khác mã, nhóm cần rà soát và thống nhất mã bằng thao tác quản lý danh mục.

CSDL mới được khởi tạo bằng init.sql đã có ba nhóm mới. Docker chỉ chạy init.sql khi thư mục dữ liệu trống; cập nhật file không tự cập nhật volume đang dùng. Dùng migration cho CSDL hiện có.

## Kiểm tra nghiệm thu

- API GET /api/categories trả về các danh mục mới khi chúng không xung đột mã/tên.
- Form tài sản lấy danh mục từ API, lưu category_id thực tế, không dùng tên danh mục cố định.
- Tài sản tạo trong REC, UPS hoặc FIRE được lưu, lọc và tra cứu QR với đúng tên danh mục.
- Chạy lại migration không nhân bản dữ liệu hoặc thay đổi dữ liệu đã tùy chỉnh.
- Các tài sản, người dùng và phiếu bảo trì hiện có được giữ nguyên.

Kiểm tra tự động schema và migration: python database/tests/verify_schema.py. Script dùng MySQL tạm, không tác động volume dự án.
