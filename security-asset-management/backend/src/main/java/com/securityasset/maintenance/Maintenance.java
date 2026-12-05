package com.securityasset.maintenance;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

public record Maintenance(
        Integer id, String maintenanceCode, Integer assetId, String assetCode, String assetName,
        Integer technicianId, String technicianName, String title, String maintenanceType,
        LocalDate scheduledDate, LocalDate completedDate, String status, BigDecimal cost,
        String notes, String serviceProvider, String result, Instant createdAt, Instant updatedAt) {
}
