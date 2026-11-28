package com.securityasset.asset;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

public record Asset(
        Integer id, String assetCode, String name, Integer categoryId, String category,
        Integer assignedUserId, String location, String status, LocalDate purchaseDate,
        String warranty, String serial, String description, String manufacturer,
        String model, String supplier, BigDecimal purchasePrice, LocalDate warrantyExpiryDate,
        Instant createdAt, Instant updatedAt) {
}
