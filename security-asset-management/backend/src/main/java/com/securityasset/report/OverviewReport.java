package com.securityasset.report;

import java.time.Instant;
import java.util.List;

public record OverviewReport(
        Instant generatedAt, AssetCounts assets, List<CategoryCounts> categories,
        MaintenanceCounts maintenances) {

    public record AssetCounts(long total, long active, long maintenance, long broken) {
    }

    public record CategoryCounts(
            int categoryId, String category, long total, long active, long maintenance, long broken) {
    }

    public record MaintenanceCounts(long total, long pending, long inProgress, long done) {
    }
}
