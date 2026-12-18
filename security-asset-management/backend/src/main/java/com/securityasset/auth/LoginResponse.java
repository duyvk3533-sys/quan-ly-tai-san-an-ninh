package com.securityasset.auth;

import java.time.Instant;

public record LoginResponse(
        String token,
        String tokenType,
        Instant expiresAt,
        AuthUser user) {
}
