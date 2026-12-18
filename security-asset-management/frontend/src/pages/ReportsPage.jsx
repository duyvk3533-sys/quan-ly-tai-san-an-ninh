import { useEffect, useState } from 'react';
import api, { getApiError } from '../services/api';
import { hasRole } from '../services/auth';
import './ReportsPage.css';

const assetStates = [
  ['active', 'Đang hoạt động', ''],
  ['maintenance', 'Đang bảo trì', 'warning'],
  ['broken', 'Hỏng', 'danger'],
];
const maintenanceStates = [
  ['pending', 'Chờ xử lý', 'status-warning'],
  ['in_progress', 'Đang xử lý', 'status-default'],
  ['done', 'Hoàn tất', 'status-success'],
];

export default function ReportsPage() {
  const [data, setData] = useState({ report: null, categories: [] });
  const [categoryId, setCategoryId] = useState('');
  const [assetStatus, setAssetStatus] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');
  const [exportError, setExportError] = useState('');

  async function downloadCsv(kind) {
    if (exporting) return;
    setExporting(kind);
    setExportError('');
    try {
      const endpoint = kind === 'assets' ? '/reports/export/assets' : '/reports/export/maintenances';
      const params = kind === 'assets'
        ? { category_id: categoryId || undefined, status: assetStatus || undefined }
        : undefined;
      const response = await api.get(endpoint, { params, responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = kind === 'assets' ? 'bao-cao-tai-san.csv' : 'bao-cao-bao-tri.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setExportError(getApiError(err));
    } finally {
      setExporting('');
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const params = {
      category_id: categoryId || undefined,
      status: assetStatus || undefined,
    };
    Promise.all([
      api.get('/reports/overview', { params, signal: controller.signal }),
      api.get('/categories', { signal: controller.signal }),
    ])
      .then(([report, categories]) => {
        if (!controller.signal.aborted) setData({
          report: report.data,
          categories: categories.data,
        });
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(getApiError(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [categoryId, assetStatus, revision]);

  const report = data.report;

  return (
    <div className="reports-page">
      <section className="panel" aria-labelledby="reports-heading">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Báo cáo</p>
            <h2 id="reports-heading">Báo cáo tổng quan</h2>
          </div>
          <div className="row-actions" style={{ flexWrap: 'wrap' }}>
            {hasRole('admin') && (
              <>
                <button
                  type="button"
                  className="primary-button"
                  disabled={loading || !!exporting}
                  onClick={() => downloadCsv('assets')}
                >
                  {exporting === 'assets' ? 'Đang xuất...' : 'Xuất CSV tài sản'}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={loading || !!exporting}
                  onClick={() => downloadCsv('maintenances')}
                >
                  {exporting === 'maintenances' ? 'Đang xuất...' : 'Xuất CSV bảo trì'}
                </button>
              </>
            )}
            <button
              type="button"
              className="secondary-button"
              disabled={loading}
              onClick={() => setRevision((value) => value + 1)}
            >
              Tải lại báo cáo
            </button>
          </div>
        </div>
        {exportError && <p role="alert" className="feedback feedback-error">{exportError}</p>}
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

      {!loading && !error && report && (
        <>
          <section aria-label="Tổng hợp tài sản">
            <div className="stats-grid">
              <div className="stat-card primary">
                <span>Tổng tài sản</span>
                <strong>{report.assets.total}</strong>
                <small>Theo bộ lọc hiện tại</small>
              </div>
              {assetStates.map(([value, label, tone]) => (
                <div className={'stat-card ' + tone} key={value}>
                  <span>{label}</span>
                  <strong>{report.assets[value]}</strong>
                  <small>Theo bộ lọc hiện tại</small>
                </div>
              ))}
            </div>
          </section>

          {report.assets.total === 0 && (
            <p role="status" className="muted-text">Không có tài sản phù hợp bộ lọc.</p>
          )}

          <section className="panel" aria-labelledby="category-report-heading">
            <div className="panel-header">
              <h2 id="category-report-heading">Thống kê tài sản theo danh mục</h2>
            </div>
            {report.categories.length === 0 ? (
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
                    {report.categories.map((group) => (
                      <tr key={group.category_id}>
                        <td>{group.category}</td><td>{group.total}</td><td>{group.active}</td>
                        <td>{group.maintenance}</td><td>{group.broken}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row">Tổng cộng</th><td>{report.assets.total}</td>
                      <td>{report.assets.active}</td><td>{report.assets.maintenance}</td>
                      <td>{report.assets.broken}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="maintenance-report-heading">
            <div className="panel-header">
              <h2 id="maintenance-report-heading">Thống kê phiếu bảo trì</h2>
              <span>Tổng phiếu: <strong>{report.maintenances.total}</strong></span>
            </div>
            <p className="muted-text">Các phiếu thuộc những tài sản phù hợp bộ lọc hiện tại.</p>
            <div className="report-maintenance-grid">
              {maintenanceStates.map(([value, label, tone]) => (
                <div className="report-maintenance-card" key={value}>
                  <span className={'status ' + tone}>{label}</span>
                  <strong>{report.maintenances[value]}</strong>
                  <span>phiếu</span>
                </div>
              ))}
            </div>
            {report.maintenances.total === 0 && (
              <p className="muted-text">Chưa có phiếu bảo trì cho các tài sản này.</p>
            )}
          </section>

          <p className="muted-text">
            Cập nhật lúc {new Date(report.generated_at).toLocaleString('vi-VN')}. Chọn tải lại để lấy số liệu mới nhất.
          </p>
        </>
      )}
    </div>
  );
}
