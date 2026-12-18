package com.securityasset.auth;

import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional(readOnly = true)
public class AuthService {
    private final UserRepository users;
    private final JwtService jwt;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

    public AuthService(UserRepository users, JwtService jwt) {
        this.users = users;
        this.jwt = jwt;
    }

    public LoginResponse login(LoginRequest request) {
        UserRepository.StoredUser stored = users.findByUsername(request.username())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED, "Tên đăng nhập hoặc mật khẩu không đúng."));
        if (!stored.active()) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED, "Tài khoản đã bị khóa hoặc ngừng hoạt động.");
        }
        if (!passwordEncoder.matches(request.password(), stored.passwordHash())) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED, "Tên đăng nhập hoặc mật khẩu không đúng.");
        }
        Instant now = Instant.now();
        String token = jwt.generate(stored.user(), now);
        return new LoginResponse(token, "Bearer", jwt.expiresAtFrom(now), stored.user());
    }
}
