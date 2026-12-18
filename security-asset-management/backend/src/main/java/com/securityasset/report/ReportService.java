package com.securityasset.report;

import com.securityasset.asset.Asset;
import com.securityasset.asset.AssetRepository;
import com.securityasset.maintenance.Maintenance;
import com.securityasset.maintenance.MaintenanceRepository;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class ReportService {
    private static final byte[] UTF8_BOM = {(byte) 0xEF, (byte) 0xBB, (byte) 0xBF};

    private final ReportRepository repository;
    private final AssetRepository assets;
    private final MaintenanceRepository maintenances;

    public ReportService(ReportRepository repository, AssetRepository assets, MaintenanceRepository maintenances) {
        this.repository = repository;
        this.assets = assets;
        this.maintenances = maintenances;
    }

    public OverviewReport overview(Integer categoryId, String status) {
        var categories = repository.categories(categoryId, status);
        long total = 0;
        long active = 0;
        long maintenance = 0;
        long broken = 0;
        for (var category : categories) {
            total += category.total();
            active += category.active();
            maintenance += category.maintenance();
            broken += category.broken();
        }
        var maintenanceSummary = repository.maintenances(categoryId, status);
        return new OverviewReport(
                Instant.now(), new OverviewReport.AssetCounts(total, active, maintenance, broken),
                categories, maintenanceSummary);
    }

    public byte[] exportAssetsCsv(Integer categoryId, String status) {
        List<Asset> rows = assets.findAll(categoryId, status);
        var csv = new StringBuilder();
        csv.append("Mã TS,Tên thiết bị,Danh mục,Vị trí,Trạng thái,Ngày mua,Bảo hành,Hết bảo hành,Số serial,Hãng,Model,Nhà cung cấp,Giá mua (VND)\r\n");
        for (Asset asset : rows) {
            appendRow(csv,
                    asset.assetCode(), asset.name(), asset.category(), asset.location(),
                    translateAssetStatus(asset.status()), str(asset.purchaseDate()), asset.warranty(),
                    str(asset.warrantyExpiryDate()), asset.serial(), asset.manufacturer(),
                    asset.model(), asset.supplier(), str(asset.purchasePrice()));
        }
        return withBom(csv.toString());
    }

    public byte[] exportMaintenancesCsv(Integer assetId, String status) {
        List<Maintenance> rows = maintenances.findAll(assetId, status);
        var csv = new StringBuilder();
        csv.append("Mã phiếu,Mã TS,Tên thiết bị,Kỹ thuật viên,Tiêu đề,Loại bảo trì,Ngày dự kiến,Ngày hoàn thành,Trạng thái,Chi phí (VND),Đơn vị thực hiện,Kết quả\r\n");
        for (Maintenance m : rows) {
            appendRow(csv,
                    m.maintenanceCode(), m.assetCode(), m.assetName(), m.technicianName(),
                    m.title(), m.maintenanceType(), str(m.scheduledDate()), str(m.completedDate()),
                    translateMaintenanceStatus(m.status()), str(m.cost()), m.serviceProvider(), m.result());
        }
        return withBom(csv.toString());
    }

    private static void appendRow(StringBuilder builder, String... fields) {
        for (int i = 0; i < fields.length; i++) {
            if (i > 0) {
                builder.append(',');
            }
            String value = fields[i] == null ? "" : fields[i];
            if (value.contains(",") || value.contains("\"") || value.contains("\n") || value.contains("\r")) {
                builder.append('"').append(value.replace("\"", "\"\"")).append('"');
            } else {
                builder.append(value);
            }
        }
        builder.append("\r\n");
    }

    private static byte[] withBom(String content) {
        byte[] body = content.getBytes(StandardCharsets.UTF_8);
        byte[] result = new byte[UTF8_BOM.length + body.length];
        System.arraycopy(UTF8_BOM, 0, result, 0, UTF8_BOM.length);
        System.arraycopy(body, 0, result, UTF8_BOM.length, body.length);
        return result;
    }

    private static String str(Object value) {
        return value == null ? "" : value.toString();
    }

    private static String translateAssetStatus(String status) {
        return switch (status == null ? "" : status) {
            case "active" -> "Hoạt động";
            case "maintenance" -> "Bảo trì";
            case "broken" -> "Hỏng";
            default -> status == null ? "" : status;
        };
    }

    private static String translateMaintenanceStatus(String status) {
        return switch (status == null ? "" : status) {
            case "pending" -> "Chờ xử lý";
            case "in-progress" -> "Đang xử lý";
            case "done" -> "Hoàn tất";
            default -> status == null ? "" : status;
        };
    }
}
