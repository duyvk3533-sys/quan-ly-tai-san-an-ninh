import { useEffect, useMemo, useState } from 'react';
import api, { getApiError } from '../services/api';
import './ReportsPage.css';

const assetStates = [
  ['active', 'Đang hoạt động', ''],
  ['maintenance', 'Đang bảo trì', 'warning'],
  ['broken', 'Hỏng', 'danger'],
];
const maintenanceStates = [
  ['pending', 'Chờ xử lý', 'status-warning'],
  ['in-progress', 'Đang xử lý', 'status-default'],
  ['done', 'Hoàn tất', 'status-success'],
];

export default function ReportsPage() {
  const [data, setData] = useState({ assets: [], categories: [], maintenances: [] });
  const [categoryId, setCategoryId] = useState('');
  const [assetStatus, setAssetStatus] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadedAt, setLoadedAt] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const params = {
      category_id: categoryId || undefined,
      status: assetStatus || undefined,
    };
    Promise.all([
      api.get('/assets', { params, signal: controller.signal }),
      api.get('/categories', { signal: controller.signal }),
      api.get('/maintenances', { signal: controller.signal }),
    ])
      .then(([assets, categories, maintenances]) => {
        if (controller.signal.aborted) return;
        setData({
          assets: assets.data,
          categories: categories.data,
          maintenances: maintenances.data,
        });
        setLoadedAt(new Date());
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(getApiError(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [categoryId, assetStatus, revision]);

  const summary = useMemo(() => {
    const counts = { active: 0, maintenance: 0, broken: 0 };
    const groups = new Map(
      data.categories
        .filter((category) => !categoryId || String(category.id) === categoryId)
        .map((category) => [category.id, {
          id: category.id, name: category.name,
          total: 0, active: 0, maintenance: 0, broken: 0,
        }]),
    );
    const assetIds = new Set();
    for (const asset of data.assets) {
      assetIds.add(asset.id);
      counts[asset.status] += 1;
      if (!groups.has(asset.category_id)) {
        groups.set(asset.category_id, {
          id: asset.category_id, name: asset.category,
          total: 0, active: 0, maintenance: 0, broken: 0,
        });
      }
      const group = groups.get(asset.category_id);
      group.total += 1;
      group[asset.status] += 1;
    }
    const maintenanceCounts = { pending: 0, 'in-progress': 0, done: 0 };
    let maintenanceTotal = 0;
    for (const maintenance of data.maintenances) {
      if (!assetIds.has(maintenance.asset_id)) continue;
      maintenanceCounts[maintenance.status] += 1;
      maintenanceTotal += 1;
    }
    return {
      counts,
      groups: Array.from(groups.values()),
      maintenanceCounts,
      maintenanceTotal,
    };
  }, [data, categoryId]);

  return (
    <div className="reports-page">
      <section className="panel" aria-labelledby="reports-heading">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Báo cáo</p>
            <h2 id="reports-heading">Báo cáo tổng quan</h2>
          </div>
          <button
            type="button"
            className="secondary-button"
            disabled={loading}
            onClick={() => setRevision((value) => value + 1)}
          >
            Tải lại báo cáo
          </button>
        </div>
        <p className="muted-text">Số liệu hiện tại của các tài sản phù hợp bộ lọc.</p>
        <div className="filter-row">
          <div className="report-filter">
            <label htmlFor="report-category">Danh mục báo cáo</label>
            <select
              id="report-category"
              className="search-input"
              value={categoryId}
              disabled={loading && data.categories.length === 0}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">Tất cả danh mục</option>
              {data.categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
          </div>
          <div className="report-filter">
            <label htmlFor="report-status">Trạng thái tài sản báo cáo</label>
            <select
              id="report-status"
              className="search-input"
              value={assetStatus}
              onChange={(event) => setAssetStatus(event.target.value)}
            >
              <option value="">Tất cả trạng thái</option>
              {assetStates.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {loading && <p role="status" className="loading-text">Đang tải báo cáo...</p>}
      {!loading && error && (
        <div role="alert" className="feedback feedback-error">
          Không tải được báo cáo: {error}
          <button type="button" onClick={() => setRevision((value) => value + 1)}>Thử lại</button>
        </div>
      )}

      {!loading && !error && (
        <>
          <section aria-label="Tổng hợp tài sản">
            <div className="stats-grid">
              <div className="stat-card primary">
                <span>Tổng tài sản</span>
                <strong>{data.assets.length}</strong>
                <small>Theo bộ lọc hiện tại</small>
              </div>
              {assetStates.map(([value, label, tone]) => (
                <div className={'stat-card ' + tone} key={value}>
                  <span>{label}</span>
                  <strong>{summary.counts[value]}</strong>
                  <small>Theo bộ lọc hiện tại</small>
                </div>
              ))}
            </div>
          </section>

          {data.assets.length === 0 && (
            <p role="status" className="muted-text">Không có tài sản phù hợp bộ lọc.</p>
          )}

          <section className="panel" aria-labelledby="category-report-heading">
            <div className="panel-header">
              <h2 id="category-report-heading">Thống kê tài sản theo danh mục</h2>
            </div>
            {summary.groups.length === 0 ? (
              <p className="muted-text">Chưa có danh mục thiết bị.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Danh mục</th><th>Tổng</th><th>Hoạt động</th><th>Bảo trì</th><th>Hỏng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.groups.map((group) => (
                      <tr key={group.id}>
                        <td>{group.name}</td><td>{group.total}</td><td>{group.active}</td>
                        <td>{group.maintenance}</td><td>{group.broken}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row">Tổng cộng</th><td>{data.assets.length}</td>
                      <td>{summary.counts.active}</td><td>{summary.counts.maintenance}</td>
                      <td>{summary.counts.broken}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="maintenance-report-heading">
            <div className="panel-header">
              <h2 id="maintenance-report-heading">Thống kê phiếu bảo trì</h2>
              <span>Tổng phiếu: <strong>{summary.maintenanceTotal}</strong></span>
            </div>
            <p className="muted-text">Các phiếu thuộc những tài sản phù hợp bộ lọc hiện tại.</p>
            <div className="report-maintenance-grid">
              {maintenanceStates.map(([value, label, tone]) => (
                <div className="report-maintenance-card" key={value}>
                  <span className={'status ' + tone}>{label}</span>
                  <strong>{summary.maintenanceCounts[value]}</strong>
                  <span>phiếu</span>
                </div>
              ))}
            </div>
            {summary.maintenanceTotal === 0 && (
              <p className="muted-text">Chưa có phiếu bảo trì cho các tài sản này.</p>
            )}
          </section>

          <p className="muted-text">
            Cập nhật lúc {loadedAt?.toLocaleString('vi-VN')}. Chọn tải lại để lấy số liệu mới nhất.
          </p>
        </>
      )}
    </div>
  );
}
