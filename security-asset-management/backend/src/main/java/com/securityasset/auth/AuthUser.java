package com.securityasset.auth;

public record AuthUser(
        int id,
        String username,
        String fullName,
        String email,
        String role,
        String department,
        String phone) {
}
