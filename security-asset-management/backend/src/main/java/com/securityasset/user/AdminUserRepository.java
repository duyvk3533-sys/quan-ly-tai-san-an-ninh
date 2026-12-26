package com.securityasset.user;

import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class AdminUserRepository {
    private static final String COLUMNS = "id, username, full_name, email, role, department, phone, "
            + "is_active, created_at, updated_at";
    private static final RowMapper<ManagedUser> MAPPER = (row, index) -> new ManagedUser(
            row.getInt("id"), row.getString("username"), row.getString("full_name"),
            row.getString("email"), row.getString("role"), row.getString("department"),
            row.getString("phone"), row.getBoolean("is_active"),
            row.getTimestamp("created_at").toInstant(), row.getTimestamp("updated_at").toInstant());
    private final JdbcClient jdbc;

    public AdminUserRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<ManagedUser> findAll() {
        return jdbc.sql("SELECT " + COLUMNS + " FROM users ORDER BY id").query(MAPPER).list();
    }

    public Optional<ManagedUser> findById(int id) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM users WHERE id = :id")
                .param("id", id).query(MAPPER).optional();
    }

    public Optional<ManagedUser> findByIdForUpdate(int id) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM users WHERE id = :id FOR UPDATE")
                .param("id", id).query(MAPPER).optional();
    }

    public List<Integer> lockActiveAdminIds() {
        return jdbc.sql("SELECT id FROM users WHERE role = 'admin' AND is_active = TRUE ORDER BY id FOR UPDATE")
                .query(Integer.class).list();
    }

    public int insert(CreateUserRequest request, String passwordHash) {
        var key = new GeneratedKeyHolder();
        bindProfile(jdbc.sql("""
                INSERT INTO users (username, full_name, email, password_hash, role, department, phone, is_active)
                VALUES (:username, :fullName, :email, :passwordHash, :role, :department, :phone, :active)
                """), request.username(), request.fullName(), request.email(), request.role(),
                request.department(), request.phone(), request.isActive() == null || request.isActive())
                .param("passwordHash", passwordHash).update(key, "id");
        return key.getKey().intValue();
    }

    public int update(int id, UpdateUserRequest request, String passwordHash, boolean active) {
        var sql = new StringBuilder("""
                UPDATE users SET username = :username, full_name = :fullName, email = :email,
                role = :role, department = :department, phone = :phone, is_active = :active
                """);
        if (passwordHash != null) {
            sql.append(", password_hash = :passwordHash");
        }
        sql.append(" WHERE id = :id");
        var query = bindProfile(jdbc.sql(sql.toString()), request.username(), request.fullName(),
                request.email(), request.role(), request.department(), request.phone(), active).param("id", id);
        if (passwordHash != null) {
            query = query.param("passwordHash", passwordHash);
        }
        return query.update();
    }

    public int setActive(int id, boolean active) {
        return jdbc.sql("UPDATE users SET is_active = :active WHERE id = :id")
                .param("active", active).param("id", id).update();
    }

    private JdbcClient.StatementSpec bindProfile(JdbcClient.StatementSpec query, String username,
            String fullName, String email, String role, String department, String phone, boolean active) {
        return query.param("username", username).param("fullName", fullName).param("email", email)
                .param("role", role).param("department", department).param("phone", phone).param("active", active);
    }
}
