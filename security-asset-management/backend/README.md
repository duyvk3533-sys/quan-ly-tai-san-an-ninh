# Security Asset API — Spring Boot

Java 21, Spring Boot 4.0.10, Maven, Spring MVC, Bean Validation và Spring JDBC. Project dùng schema MySQL có sẵn, không tự tạo/sửa bảng.

```text
src/main/java/com/securityasset/
├── SecurityAssetApplication.java
├── config/                 # CORS
├── common/                 # JSON lỗi và xử lý ngoại lệ
├── category/               # Model, Request, Repository, Service, Controller
├── asset/                  # Model, Request, Repository, Service, Controller
└── qr/                     # Tra cứu mã tài sản và tạo ảnh QR
src/main/resources/application.properties
scripts/verify_api.py       # Kiểm tra HTTP với MySQL tạm và giải mã QR
scripts/DecodeQr.java       # Helper kiểm tra ảnh QR thực tế
```

Khởi động MySQL theo [README dự án](../README.md), cấu hình `.env` từ `.env.example`, rồi chạy trong thư mục này:

```powershell
mvn spring-boot:run
```

Build JAR:

```powershell
mvn -B -ntp package
java -jar target/security-asset-api-0.0.1-SNAPSHOT.jar
```

Nếu Maven báo `JAVA_HOME` không đúng, đặt đường dẫn JDK 21 trong terminal (thay đường dẫn theo máy):

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
mvn -version
```

API tự trả qr_data và qr_code_url cho tài sản. Tra cứu bằng `GET /api/scan/{assetCode}` (hoặc `GET /scan/{assetCode}`), lấy ảnh bằng `GET /api/assets/{id}/qr`.

Hợp đồng JSON, endpoint và ví dụ gọi API: [docs/api-crud.md](../docs/api-crud.md).
