package com.securityasset.auth;

import java.util.Optional;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class UserRepository {
    public record StoredUser(AuthUser user, String passwordHash, boolean active) {}

    private static final RowMapper<StoredUser> MAPPER = (row, index) -> new StoredUser(
            new AuthUser(
                    row.getInt("id"),
                    row.getString("username"),
                    row.getString("full_name"),
                    row.getString("email"),
                    row.getString("role"),
                    row.getString("department"),
                    row.getString("phone")),
            row.getString("password_hash"),
            row.getBoolean("is_active"));

    private final JdbcClient jdbc;

    public UserRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<StoredUser> findByUsername(String username) {
        return jdbc.sql("""
                SELECT id, username, full_name, email, password_hash, role, department, phone, is_active
                FROM users WHERE username = :username
                """).param("username", username).query(MAPPER).optional();
    }

    public Optional<AuthUser> findActiveById(int id) {
        return jdbc.sql("""
                SELECT id, username, full_name, email, password_hash, role, department, phone, is_active
                FROM users WHERE id = :id AND is_active = TRUE
                """).param("id", id).query(MAPPER).optional().map(StoredUser::user);
    }
}
