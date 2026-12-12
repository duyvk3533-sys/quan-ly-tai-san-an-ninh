package com.securityasset.report;

import java.time.Instant;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class ReportService {
    private final ReportRepository repository;

    public ReportService(ReportRepository repository) {
        this.repository = repository;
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
        var maintenances = repository.maintenances(categoryId, status);
        return new OverviewReport(
                Instant.now(), new OverviewReport.AssetCounts(total, active, maintenance, broken),
                categories, maintenances);
    }
}
