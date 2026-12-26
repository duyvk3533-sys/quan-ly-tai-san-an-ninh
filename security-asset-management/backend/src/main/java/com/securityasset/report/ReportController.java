package com.securityasset.report;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/reports")
public class ReportController {
    private static final MediaType CSV_UTF8 = MediaType.parseMediaType("text/csv; charset=UTF-8");

    private final ReportService service;

    public ReportController(ReportService service) {
        this.service = service;
    }

    @GetMapping("/overview")
    public ResponseEntity<OverviewReport> overview(
            @RequestParam(name = "category_id", required = false) @Positive Integer categoryId,
            @RequestParam(required = false) @Pattern(regexp = "active|maintenance|broken") String status) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(service.overview(categoryId, status));
    }

    @GetMapping("/expiring-warranties")
    public ResponseEntity<ExpiringWarrantyReport> expiringWarranties(
            @RequestParam(defaultValue = "30") @Min(30) @Max(90) int days,
            @RequestParam(name = "category_id", required = false) @Positive Integer categoryId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(service.expiringWarranties(days, categoryId));
    }

    @GetMapping("/maintenance-costs")
    public ResponseEntity<MaintenanceCostReport> maintenanceCosts(
            @RequestParam(name = "category_id", required = false) @Positive Integer categoryId,
            @RequestParam(name = "asset_id", required = false) @Positive Integer assetId,
            @RequestParam(required = false) @Pattern(regexp = "pending|in-progress|done") String status,
            @RequestParam(name = "from_date", required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
            @RequestParam(name = "to_date", required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate toDate) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(service.maintenanceCosts(categoryId, assetId, status, fromDate, toDate));
    }

    @GetMapping("/export/assets")
    public ResponseEntity<byte[]> exportAssets(
            @RequestParam(name = "category_id", required = false) @Positive Integer categoryId,
            @RequestParam(required = false) @Pattern(regexp = "active|maintenance|broken") String status) {
        return ResponseEntity.ok()
                .contentType(CSV_UTF8)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename("bao-cao-tai-san.csv").build().toString())
                .body(service.exportAssetsCsv(categoryId, status));
    }

    @GetMapping("/export/maintenances")
    public ResponseEntity<byte[]> exportMaintenances(
            @RequestParam(name = "asset_id", required = false) @Positive Integer assetId,
            @RequestParam(required = false) @Pattern(regexp = "pending|in-progress|done") String status) {
        return ResponseEntity.ok()
                .contentType(CSV_UTF8)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename("bao-cao-bao-tri.csv").build().toString())
                .body(service.exportMaintenancesCsv(assetId, status));
    }
}
