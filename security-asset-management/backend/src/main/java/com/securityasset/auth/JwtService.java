package com.securityasset.auth;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class JwtService {
    public record TokenClaims(int userId, String username, String role, Instant expiresAt) {}

    private static final String HEADER_B64 = Base64.getUrlEncoder().withoutPadding()
            .encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
    private static final Pattern SUB_PATTERN = Pattern.compile("\"sub\":(\\d+)");
    private static final Pattern USER_PATTERN = Pattern.compile("\"username\":\"([^\"]+)\"");
    private static final Pattern ROLE_PATTERN = Pattern.compile("\"role\":\"([^\"]+)\"");
    private static final Pattern EXP_PATTERN = Pattern.compile("\"exp\":(\\d+)");

    private final byte[] secret;
    private final long expirationSeconds;

    public JwtService(
            @Value("${app.jwt.secret}") String secret,
            @Value("${app.jwt.expiration-seconds:28800}") long expirationSeconds) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalArgumentException("app.jwt.secret must not be blank");
        }
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
        this.expirationSeconds = Math.max(60L, expirationSeconds);
    }

    public String generate(AuthUser user, Instant now) {
        long iat = now.getEpochSecond();
        long exp = iat + expirationSeconds;
        String payloadJson = "{\"sub\":" + user.id()
                + ",\"username\":\"" + escape(user.username()) + "\""
                + ",\"role\":\"" + escape(user.role()) + "\""
                + ",\"iat\":" + iat
                + ",\"exp\":" + exp + "}";
        String payloadB64 = Base64.getUrlEncoder().withoutPadding()
                .encodeToString(payloadJson.getBytes(StandardCharsets.UTF_8));
        String signingInput = HEADER_B64 + "." + payloadB64;
        String signatureB64 = Base64.getUrlEncoder().withoutPadding().encodeToString(sign(signingInput));
        return signingInput + "." + signatureB64;
    }

    public Instant expiresAtFrom(Instant now) {
        return now.plusSeconds(expirationSeconds);
    }

    public Optional<TokenClaims> verify(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        String[] parts = token.split("\\.");
        if (parts.length != 3 || !HEADER_B64.equals(parts[0])) {
            return Optional.empty();
        }
        try {
            byte[] providedSig = Base64.getUrlDecoder().decode(parts[2]);
            byte[] expectedSig = sign(parts[0] + "." + parts[1]);
            if (!MessageDigest.isEqual(providedSig, expectedSig)) {
                return Optional.empty();
            }
            String payload = new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8);
            Matcher sub = SUB_PATTERN.matcher(payload);
            Matcher username = USER_PATTERN.matcher(payload);
            Matcher role = ROLE_PATTERN.matcher(payload);
            Matcher exp = EXP_PATTERN.matcher(payload);
            if (!sub.find() || !username.find() || !role.find() || !exp.find()) {
                return Optional.empty();
            }
            Instant expiresAt = Instant.ofEpochSecond(Long.parseLong(exp.group(1)));
            if (Instant.now().isAfter(expiresAt)) {
                return Optional.empty();
            }
            return Optional.of(new TokenClaims(
                    Integer.parseInt(sub.group(1)), username.group(1), role.group(1), expiresAt));
        } catch (IllegalArgumentException exception) {
            return Optional.empty();
        }
    }

    private byte[] sign(String input) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return mac.doFinal(input.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Cannot compute HMAC-SHA256", exception);
        }
    }

    private static String escape(String value) {
        return value.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}
