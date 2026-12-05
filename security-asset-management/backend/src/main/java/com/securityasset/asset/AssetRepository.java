package com.securityasset.asset;

import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class AssetRepository {
    private static final String SELECT = """
            SELECT a.*, c.name AS category FROM assets a
            JOIN categories c ON c.id = a.category_id
            """;
    private static final RowMapper<Asset> MAPPER = (row, index) -> new Asset(
            row.getInt("id"), row.getString("asset_code"), row.getString("name"),
            row.getInt("category_id"), row.getString("category"),
            row.getObject("assigned_user_id", Integer.class), row.getString("location"),
            row.getString("status"), row.getObject("purchase_date", java.time.LocalDate.class),
            row.getString("warranty"), row.getString("serial"), row.getString("description"),
            row.getString("manufacturer"), row.getString("model"), row.getString("supplier"),
            row.getBigDecimal("purchase_price"),
            row.getObject("warranty_expiry_date", java.time.LocalDate.class),
            row.getTimestamp("created_at").toInstant(), row.getTimestamp("updated_at").toInstant());
    private final JdbcClient jdbc;

    public AssetRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Asset> findAll(Integer categoryId, String status) {
        var sql = new StringBuilder(SELECT).append(" WHERE 1 = 1");
        if (categoryId != null) {
            sql.append(" AND a.category_id = :categoryId");
        }
        if (status != null) {
            sql.append(" AND a.status = :status");
        }
        sql.append(" ORDER BY a.created_at DESC, a.id DESC");
        JdbcClient.StatementSpec statement = jdbc.sql(sql.toString());
        if (categoryId != null) {
            statement = statement.param("categoryId", categoryId);
        }
        if (status != null) {
            statement = statement.param("status", status);
        }
        return statement.query(MAPPER).list();
    }

    public Optional<Asset> findById(int id) {
        return jdbc.sql(SELECT + " WHERE a.id = :id").param("id", id).query(MAPPER).optional();
    }

    public Optional<Asset> findByCode(String code) {
        return jdbc.sql(SELECT + " WHERE a.asset_code = :code")
                .param("code", code).query(MAPPER).optional();
    }

    public boolean userExists(int id) {
        return jdbc.sql("SELECT EXISTS(SELECT 1 FROM users WHERE id = :id)")
                .param("id", id).query(Boolean.class).single();
    }

    public int insert(AssetRequest request) {
        var key = new GeneratedKeyHolder();
        bind(jdbc.sql("""
                INSERT INTO assets (asset_code, name, category_id, assigned_user_id, location, status,
                purchase_date, warranty, serial, description, manufacturer, model, supplier,
                purchase_price, warranty_expiry_date)
                VALUES (:code, :name, :category, :user, :location, :status, :purchaseDate, :warranty,
                :serial, :description, :manufacturer, :model, :supplier, :price, :warrantyExpiry)
                """), request).update(key, "id");
        return key.getKey().intValue();
    }

    public int update(int id, AssetRequest request) {
        return bind(jdbc.sql("""
                UPDATE assets SET asset_code = :code, name = :name, category_id = :category,
                assigned_user_id = :user, location = :location, status = :status,
                purchase_date = :purchaseDate, warranty = :warranty, serial = :serial,
                description = :description, manufacturer = :manufacturer, model = :model,
                supplier = :supplier, purchase_price = :price, warranty_expiry_date = :warrantyExpiry
                WHERE id = :id
                """), request).param("id", id).update();
    }

    public int delete(int id) {
        return jdbc.sql("DELETE FROM assets WHERE id = :id").param("id", id).update();
    }

    private JdbcClient.StatementSpec bind(JdbcClient.StatementSpec statement, AssetRequest request) {
        return statement.param("code", request.assetCode()).param("name", request.name())
                .param("category", request.categoryId()).param("user", request.assignedUserId())
                .param("location", request.location()).param("status", request.status())
                .param("purchaseDate", request.purchaseDate()).param("warranty", request.warranty())
                .param("serial", request.serial()).param("description", request.description())
                .param("manufacturer", request.manufacturer()).param("model", request.model())
                .param("supplier", request.supplier()).param("price", request.purchasePrice())
                .param("warrantyExpiry", request.warrantyExpiryDate());
    }
}
