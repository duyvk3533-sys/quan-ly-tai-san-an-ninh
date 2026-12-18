package com.securityasset.report;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/reports")
public class ReportController {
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
}
