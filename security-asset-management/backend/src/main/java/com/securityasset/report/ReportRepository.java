package com.securityasset.report;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class ReportRepository {
    private final JdbcClient jdbc;

    public ReportRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<OverviewReport.CategoryCounts> categories(Integer categoryId, String status) {
        var sql = new StringBuilder("""
                SELECT c.id AS category_id, c.name AS category, COUNT(a.id) AS total,
                       SUM(CASE WHEN a.status = 'active' THEN 1 ELSE 0 END) AS active,
                       SUM(CASE WHEN a.status = 'maintenance' THEN 1 ELSE 0 END) AS maintenance,
                       SUM(CASE WHEN a.status = 'broken' THEN 1 ELSE 0 END) AS broken
                FROM categories c
                LEFT JOIN assets a ON a.category_id = c.id
                """);
        if (status != null) {
            sql.append(" AND a.status = :status");
        }
        sql.append(" WHERE 1 = 1");
        if (categoryId != null) {
            sql.append(" AND c.id = :categoryId");
        }
        sql.append(" GROUP BY c.id, c.name ORDER BY c.id");
        return bind(jdbc.sql(sql.toString()), categoryId, status).query((row, index) ->
                new OverviewReport.CategoryCounts(
                        row.getInt("category_id"), row.getString("category"), row.getLong("total"),
                        row.getLong("active"), row.getLong("maintenance"), row.getLong("broken"))).list();
    }

    public OverviewReport.MaintenanceCounts maintenances(Integer categoryId, String status) {
        var sql = new StringBuilder("""
                SELECT COUNT(*) AS total,
                       COALESCE(SUM(CASE WHEN m.status = 'pending' THEN 1 ELSE 0 END), 0) AS pending,
                       COALESCE(SUM(CASE WHEN m.status = 'in-progress' THEN 1 ELSE 0 END), 0) AS in_progress,
                       COALESCE(SUM(CASE WHEN m.status = 'done' THEN 1 ELSE 0 END), 0) AS done
                FROM maintenances m
                JOIN assets a ON a.id = m.asset_id
                WHERE 1 = 1
                """);
        if (categoryId != null) {
            sql.append(" AND a.category_id = :categoryId");
        }
        if (status != null) {
            sql.append(" AND a.status = :status");
        }
        return bind(jdbc.sql(sql.toString()), categoryId, status).query((row, index) ->
                new OverviewReport.MaintenanceCounts(
                        row.getLong("total"), row.getLong("pending"),
                        row.getLong("in_progress"), row.getLong("done"))).single();
    }

    public List<ExpiringWarrantyReport.WarrantyAsset> expiringWarranties(
            LocalDate asOf, LocalDate throughDate, Integer categoryId) {
        var sql = new StringBuilder("""
                SELECT a.id, a.asset_code, a.name, a.category_id, c.name AS category,
                       a.warranty_expiry_date
                FROM assets a
                JOIN categories c ON c.id = a.category_id
                WHERE a.warranty_expiry_date >= :asOf
                  AND a.warranty_expiry_date <= :throughDate
                """);
        if (categoryId != null) {
            sql.append(" AND a.category_id = :categoryId");
        }
        sql.append(" ORDER BY a.warranty_expiry_date, a.id");
        var query = jdbc.sql(sql.toString()).param("asOf", asOf).param("throughDate", throughDate);
        if (categoryId != null) {
            query = query.param("categoryId", categoryId);
        }
        return query.query((row, index) -> {
            LocalDate expiryDate = row.getObject("warranty_expiry_date", LocalDate.class);
            return new ExpiringWarrantyReport.WarrantyAsset(
                    row.getInt("id"), row.getString("asset_code"), row.getString("name"),
                    row.getInt("category_id"), row.getString("category"), expiryDate,
                    ChronoUnit.DAYS.between(asOf, expiryDate));
        }).list();
    }

    public List<MaintenanceCostReport.StatusCost> maintenanceCosts(
            Integer categoryId, Integer assetId, String status, LocalDate fromDate, LocalDate toDate) {
        var sql = new StringBuilder("""
                SELECT m.status, COUNT(*) AS maintenance_count, COALESCE(SUM(m.cost), 0) AS total_cost
                FROM maintenances m
                JOIN assets a ON a.id = m.asset_id
                WHERE 1 = 1
                """);
        if (categoryId != null) {
            sql.append(" AND a.category_id = :categoryId");
        }
        if (assetId != null) {
            sql.append(" AND m.asset_id = :assetId");
        }
        if (status != null) {
            sql.append(" AND m.status = :status");
        }
        if (fromDate != null) {
            sql.append(" AND m.scheduled_date >= :fromDate");
        }
        if (toDate != null) {
            sql.append(" AND m.scheduled_date <= :toDate");
        }
        sql.append(" GROUP BY m.status");
        var query = jdbc.sql(sql.toString());
        if (categoryId != null) {
            query = query.param("categoryId", categoryId);
        }
        if (assetId != null) {
            query = query.param("assetId", assetId);
        }
        if (status != null) {
            query = query.param("status", status);
        }
        if (fromDate != null) {
            query = query.param("fromDate", fromDate);
        }
        if (toDate != null) {
            query = query.param("toDate", toDate);
        }
        return query.query((row, index) -> new MaintenanceCostReport.StatusCost(
                row.getString("status"), row.getLong("maintenance_count"),
                row.getBigDecimal("total_cost"))).list();
    }

    private JdbcClient.StatementSpec bind(
            JdbcClient.StatementSpec query, Integer categoryId, String status) {
        if (categoryId != null) {
            query = query.param("categoryId", categoryId);
        }
        if (status != null) {
            query = query.param("status", status);
        }
        return query;
    }
}
