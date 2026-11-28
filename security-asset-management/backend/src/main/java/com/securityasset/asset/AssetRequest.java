package com.securityasset.asset;

import java.math.BigDecimal;
import java.time.LocalDate;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.*;

public record AssetRequest(
        @NotBlank @Size(max = 50) String assetCode,
        @NotBlank @Size(max = 255) String name,
        @NotNull @Positive Integer categoryId,
        @Positive Integer assignedUserId,
        @Size(max = 255) String location,
        @Pattern(regexp = "active|maintenance|broken") String status,
        LocalDate purchaseDate,
        @Size(max = 100) String warranty,
        @Size(max = 100) String serial,
        @Size(max = 16000) String description,
        @Size(max = 150) String manufacturer,
        @Size(max = 100) String model,
        @Size(max = 150) String supplier,
        @DecimalMin("0.00") @Digits(integer = 13, fraction = 2) BigDecimal purchasePrice,
        LocalDate warrantyExpiryDate) {
    public AssetRequest {
        assetCode = assetCode == null ? null : assetCode.strip();
        name = name == null ? null : name.strip();
        status = status == null ? "active" : status;
    }

    @JsonIgnore
    @AssertTrue(message = "Ngày hết bảo hành không được trước ngày mua.")
    public boolean isWarrantyPeriodValid() {
        return purchaseDate == null || warrantyExpiryDate == null
                || !warrantyExpiryDate.isBefore(purchaseDate);
    }
}
