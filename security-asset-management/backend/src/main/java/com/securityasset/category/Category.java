package com.securityasset.category;

import java.time.Instant;

public record Category(Integer id, String code, String name, String description,
                       Integer maintenanceIntervalDays, Instant createdAt, Instant updatedAt) {
}
