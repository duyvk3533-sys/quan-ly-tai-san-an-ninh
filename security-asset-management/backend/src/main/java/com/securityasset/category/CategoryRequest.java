package com.securityasset.category;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record CategoryRequest(
        @NotBlank @Size(max = 50) String code,
        @NotBlank @Size(max = 100) String name,
        @Size(max = 16000) String description,
        @Positive Integer maintenanceIntervalDays) {
    public CategoryRequest {
        code = code == null ? null : code.strip();
        name = name == null ? null : name.strip();
    }
}
