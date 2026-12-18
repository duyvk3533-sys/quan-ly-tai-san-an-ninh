package com.securityasset.maintenance;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class MaintenanceRepository {
    private static final String SELECT = """
            SELECT m.*, a.asset_code, a.name AS asset_name, u.full_name AS technician_name
            FROM maintenances m
            JOIN assets a ON a.id = m.asset_id
            LEFT JOIN users u ON u.id = m.technician_id
            """;
    private static final RowMapper<Maintenance> MAPPER = (row, index) -> new Maintenance(
            row.getInt("id"), row.getString("maintenance_code"), row.getInt("asset_id"),
            row.getString("asset_code"), row.getString("asset_name"),
            row.getObject("technician_id", Integer.class), row.getString("technician_name"),
            row.getString("title"), row.getString("maintenance_type"),
            row.getObject("scheduled_date", LocalDate.class),
            row.getObject("completed_date", LocalDate.class), row.getString("status"),
            row.getBigDecimal("cost"), row.getString("notes"), row.getString("service_provider"),
            row.getString("result"), row.getTimestamp("created_at").toInstant(),
            row.getTimestamp("updated_at").toInstant());
    private final JdbcClient jdbc;

    public MaintenanceRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Maintenance> findAll(Integer assetId, String status) {
        String sql = SELECT + " WHERE 1 = 1";
        if (assetId != null) {
            sql += " AND m.asset_id = :assetId";
        }
        if (status != null) {
            sql += " AND m.status = :status";
        }
        sql += " ORDER BY m.scheduled_date DESC, m.id DESC";
        JdbcClient.StatementSpec query = jdbc.sql(sql);
        if (assetId != null) {
            query = query.param("assetId", assetId);
        }
        if (status != null) {
            query = query.param("status", status);
        }
        return query.query(MAPPER).list();
    }

    public Optional<Maintenance> findById(int id) {
        return jdbc.sql(SELECT + " WHERE m.id = :id").param("id", id).query(MAPPER).optional();
    }

    public boolean isActiveTechnician(int id) {
        return jdbc.sql("""
                SELECT EXISTS(SELECT 1 FROM users
                WHERE id = :id AND role = 'technician' AND is_active = TRUE)
                """).param("id", id).query(Boolean.class).single();
    }

    public int insert(MaintenanceRequest request) {
        var key = new GeneratedKeyHolder();
        bind(jdbc.sql("""
                INSERT INTO maintenances (maintenance_code, asset_id, technician_id, title,
                maintenance_type, scheduled_date, completed_date, status, cost, notes,
                service_provider, result)
                VALUES (:code, :assetId, :technicianId, :title, :type, :scheduledDate,
                :completedDate, :status, :cost, :notes, :provider, :result)
                """), request).update(key, "id");
        return key.getKey().intValue();
    }

    public int update(int id, MaintenanceRequest request) {
        return bind(jdbc.sql("""
                UPDATE maintenances SET maintenance_code = :code, asset_id = :assetId,
                technician_id = :technicianId, title = :title, maintenance_type = :type,
                scheduled_date = :scheduledDate, completed_date = :completedDate,
                status = :status, cost = :cost, notes = :notes,
                service_provider = :provider, result = :result WHERE id = :id
                """), request).param("id", id).update();
    }

    public int delete(int id) {
        return jdbc.sql("DELETE FROM maintenances WHERE id = :id").param("id", id).update();
    }

    private JdbcClient.StatementSpec bind(JdbcClient.StatementSpec statement, MaintenanceRequest request) {
        return statement.param("code", request.maintenanceCode()).param("assetId", request.assetId())
                .param("technicianId", request.technicianId()).param("title", request.title())
                .param("type", request.maintenanceType()).param("scheduledDate", request.scheduledDate())
                .param("completedDate", request.completedDate()).param("status", request.status())
                .param("cost", request.cost()).param("notes", request.notes())
                .param("provider", request.serviceProvider()).param("result", request.result());
    }
}
