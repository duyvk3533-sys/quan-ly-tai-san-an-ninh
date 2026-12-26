package com.securityasset.report;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public record MaintenanceCostReport(
        Instant generatedAt, long totalMaintenances, BigDecimal totalCost,
        String currency, List<StatusCost> byStatus) {

    public record StatusCost(String status, long count, BigDecimal totalCost) {
    }
}
