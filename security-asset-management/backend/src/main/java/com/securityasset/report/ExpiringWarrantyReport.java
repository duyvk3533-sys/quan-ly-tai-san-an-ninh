package com.securityasset.report;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record ExpiringWarrantyReport(
        Instant generatedAt, LocalDate asOf, int days, LocalDate throughDate,
        long total, List<WarrantyAsset> assets) {

    public record WarrantyAsset(
            int id, String assetCode, String name, int categoryId, String category,
            LocalDate warrantyExpiryDate, long daysRemaining) {
    }
}
