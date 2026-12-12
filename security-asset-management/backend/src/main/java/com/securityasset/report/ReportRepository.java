package com.securityasset.report;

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
