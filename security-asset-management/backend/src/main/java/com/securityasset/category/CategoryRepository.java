package com.securityasset.category;

import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class CategoryRepository {
    private static final RowMapper<Category> MAPPER = (row, index) -> new Category(
            row.getInt("id"), row.getString("code"), row.getString("name"), row.getString("description"),
            row.getObject("maintenance_interval_days", Integer.class),
            row.getTimestamp("created_at").toInstant(), row.getTimestamp("updated_at").toInstant());
    private final JdbcClient jdbc;

    public CategoryRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Category> findAll() {
        return jdbc.sql("SELECT * FROM categories ORDER BY id").query(MAPPER).list();
    }

    public Optional<Category> findById(int id) {
        return jdbc.sql("SELECT * FROM categories WHERE id = :id")
                .param("id", id).query(MAPPER).optional();
    }

    public int insert(CategoryRequest request) {
        var key = new GeneratedKeyHolder();
        bind(jdbc.sql("""
                INSERT INTO categories (code, name, description, maintenance_interval_days)
                VALUES (:code, :name, :description, :interval)
                """), request).update(key, "id");
        return key.getKey().intValue();
    }

    public int update(int id, CategoryRequest request) {
        return bind(jdbc.sql("""
                UPDATE categories SET code = :code, name = :name, description = :description,
                maintenance_interval_days = :interval WHERE id = :id
                """), request).param("id", id).update();
    }

    public int delete(int id) {
        return jdbc.sql("DELETE FROM categories WHERE id = :id").param("id", id).update();
    }

    private JdbcClient.StatementSpec bind(JdbcClient.StatementSpec statement, CategoryRequest request) {
        return statement.param("code", request.code()).param("name", request.name())
                .param("description", request.description())
                .param("interval", request.maintenanceIntervalDays());
    }
}
