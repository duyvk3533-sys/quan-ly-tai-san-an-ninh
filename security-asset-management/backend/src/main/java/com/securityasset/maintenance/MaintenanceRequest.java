package com.securityasset.maintenance;

import com.fasterxml.jackson.annotation.JsonIgnore;
import java.math.BigDecimal;
import java.time.LocalDate;
import jakarta.validation.constraints.*;

public record MaintenanceRequest(
        @NotBlank @Size(max = 50) String maintenanceCode,
        @NotNull @Positive Integer assetId,
        @Positive Integer technicianId,
        @NotBlank @Size(max = 255) String title,
        @Pattern(regexp = "routine|repair|inspection|replacement") String maintenanceType,
        @NotNull LocalDate scheduledDate,
        LocalDate completedDate,
        @Pattern(regexp = "pending|in-progress|done") String status,
        @DecimalMin("0.00") @Digits(integer = 13, fraction = 2) BigDecimal cost,
        @Size(max = 16000) String notes,
        @Size(max = 150) String serviceProvider,
        @Size(max = 16000) String result) {
    public MaintenanceRequest {
        maintenanceCode = maintenanceCode == null ? null : maintenanceCode.strip();
        title = title == null ? null : title.strip();
        maintenanceType = maintenanceType == null ? "routine" : maintenanceType;
        status = status == null ? "pending" : status;
        cost = cost == null ? BigDecimal.ZERO : cost;
    }

    @JsonIgnore
    @AssertTrue(message = "Ngày hoàn thành phải có khi trạng thái hoàn tất và phải để trống ở các trạng thái khác.")
    public boolean isCompletionConsistent() {
        return "done".equals(status) == (completedDate != null);
    }
}
