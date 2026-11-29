package com.securityasset.asset;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

public record Asset(
        Integer id, String assetCode, String name, Integer categoryId, String category,
        Integer assignedUserId, String location, String status, LocalDate purchaseDate,
        String warranty, String serial, String description, String manufacturer,
        String model, String supplier, BigDecimal purchasePrice, LocalDate warrantyExpiryDate,
        Instant createdAt, Instant updatedAt) {
    @JsonProperty("qr_data")
    public String qrData() {
        return assetCode;
    }

    @JsonProperty("qr_code_url")
    public String qrCodeUrl() {
        return "/api/assets/" + id + "/qr";
    }
}
