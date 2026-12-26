package com.securityasset.user;

import java.time.Instant;

public record ManagedUser(
        int id, String username, String fullName, String email, String role,
        String department, String phone, boolean isActive, Instant createdAt, Instant updatedAt) {
}
