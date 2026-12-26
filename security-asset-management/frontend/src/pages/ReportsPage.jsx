import { useEffect, useState } from 'react';
import api, { getApiError } from '../services/api';
import { hasRole } from '../services/auth';
import './ReportsPage.css';

const assetStates = [
  ['active', 'Đang hoạt động', '', '#22c55e'],
  ['maintenance', 'Đang bảo trì', 'warning', '#f59e0b'],
  ['broken', 'Hỏng', 'danger', '#ef4444'],
];
const maintenanceStates = [
  ['pending', 'Chờ xử lý', 'status-warning'],
  ['in_progress', 'Đang xử lý', 'status-default'],
  ['done', 'Hoàn tất', 'status-success'],
];

const formatVnd = (value) =>
  value == null ? '0 VND' : `${Number(value).toLocaleString('vi-VN')} VND`;

export default function ReportsPage() {
  const [data, setData] = useState({ report: null, categories: [], costs: null, warranties: null });
  const [categoryId, setCategoryId] = useState('');
  const [assetStatus, setAssetStatus] = useState('');
  const [warrantyDays, setWarrantyDays] = useState('90');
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
      api.get('/reports/maintenance-costs', {
        params: { category_id: categoryId || undefined },
        signal: controller.signal,
      }),
      api.get('/reports/expiring-warranties', {
        params: { days: Number(warrantyDays), category_id: categoryId || undefined },
        signal: controller.signal,
      }),
    ])
      .then(([report, categories, costs, warranties]) => {
        if (!controller.signal.aborted) setData({
          report: report.data,
          categories: categories.data,
          costs: costs.data,
          warranties: warranties.data,
        });
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(getApiError(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [categoryId, assetStatus, warrantyDays, revision]);

  const { report, costs, warranties } = data;
  const maxCategoryTotal = Math.max(1, ...(report?.categories?.map((g) => g.total) || [1]));

  return (
    <div className="reports-page">
      <section className="panel" aria-labelledby="reports-heading">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Báo cáo</p>
            <h2 id="reports-heading">Báo cáo tổng quan &amp; Cảnh báo</h2>
          </div>
          <div className="row-actions" style={{ flexWrap: 'wrap' }}>
            {hasRole('admin') && (
              <>
                <button type="button" className="primary-button" disabled={loading || !!exporting} onClick={() => downloadCsv('assets')}>
                  {exporting === 'assets' ? 'Đang xuất...' : 'Xuất CSV tài sản'}
                </button>
                <button type="button" className="secondary-button" disabled={loading || !!exporting} onClick={() => downloadCsv('maintenances')}>
                  {exporting === 'maintenances' ? 'Đang xuất...' : 'Xuất CSV bảo trì'}
                </button>
              </>
            )}
            <button type="button" className="secondary-button" disabled={loading} onClick={() => setRevision((value) => value + 1)}>
              Tải lại báo cáo
            </button>
          </div>
        </div>
        {exportError && <p role="alert" className="feedback feedback-error">{exportError}</p>}
        <p className="muted-text">Số liệu hiện tại của các tài sản phù hợp bộ lọc.</p>
        <div className="filter-row">
          <div className="report-filter">
            <label htmlFor="report-category">Danh mục báo cáo</label>
            <select id="report-category" className="search-input" value={categoryId} disabled={loading && data.categories.length === 0} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Tất cả danh mục</option>
              {data.categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
          </div>
          <div className="report-filter">
            <label htmlFor="report-status">Trạng thái tài sản báo cáo</label>
            <select id="report-status" className="search-input" value={assetStatus} onChange={(e) => setAssetStatus(e.target.value)}>
              <option value="">Tất cả trạng thái</option>
              {assetStates.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
          <div className="report-filter">
            <label htmlFor="report-warranty-days">Cảnh báo bảo hành trong</label>
            <select id="report-warranty-days" className="search-input" value={warrantyDays} onChange={(e) => setWarrantyDays(e.target.value)}>
              <option value="30">30 ngày tới</option>
              <option value="60">60 ngày tới</option>
              <option value="90">90 ngày tới</option>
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
                  <small>{report.assets.total ? Math.round((report.assets[value] / report.assets.total) * 100) : 0}% tổng thiết bị</small>
                </div>
              ))}
            </div>
          </section>

          <section className="panel" aria-labelledby="chart-heading">
            <div className="panel-header">
              <h2 id="chart-heading">Biểu đồ phân bổ thiết bị theo danh mục</h2>
              {costs && (
                <span>Tổng chi phí bảo trì: <strong>{formatVnd(costs.total_cost)}</strong> ({costs.total_maintenances} phiếu)</span>
              )}
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              {report.categories.map((group) => {
                const pct = Math.round((group.total / maxCategoryTotal) * 100);
                return (
                  <div key={group.category_id} style={{ display: 'grid', gridTemplateColumns: '170px 1fr 90px', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{group.category}</span>
                    <div style={{ background: '#e2e8f0', borderRadius: 999, height: 14, overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, background: 'linear-gradient(90deg, #2563eb, #3b82f6)', height: '100%', borderRadius: 999 }} />
                    </div>
                    <span style={{ textAlign: 'right', fontSize: 13, color: '#334155' }}><strong>{group.total}</strong> thiết bị</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel" aria-labelledby="warranty-heading">
            <div className="panel-header">
              <h2 id="warranty-heading">Cảnh báo thiết bị sắp hết bảo hành ({warranties?.days || warrantyDays} ngày tới)</h2>
              <span className={'status ' + ((warranties?.total || 0) > 0 ? 'status-warning' : 'status-success')}>
                {warranties?.total || 0} thiết bị
              </span>
            </div>
            {!warranties?.assets?.length ? (
              <p className="muted-text">Không có thiết bị nào sắp hết hạn bảo hành trong khoảng thời gian đã chọn.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Mã TS</th><th>Tên thiết bị</th><th>Danh mục</th><th>Ngày hết bảo hành</th><th>Còn lại</th>
                    </tr>
                  </thead>
                  <tbody>
                    {warranties.assets.map((item) => (
                      <tr key={item.id}>
                        <td><strong>{item.asset_code}</strong></td>
                        <td>{item.name}</td>
                        <td>{item.category}</td>
                        <td>{item.warranty_expiry_date}</td>
                        <td>
                          <span className={'status ' + (item.days_remaining <= 15 ? 'status-danger' : 'status-warning')}>
                            {item.days_remaining} ngày
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="maintenance-report-heading">
            <div className="panel-header">
              <h2 id="maintenance-report-heading">Thống kê phiếu &amp; chi phí bảo trì</h2>
              <span>Tổng: <strong>{report.maintenances.total} phiếu</strong>{costs ? ` • ${formatVnd(costs.total_cost)}` : ''}</span>
            </div>
            <div className="report-maintenance-grid">
              {maintenanceStates.map(([value, label, tone]) => {
                const statusKey = value === 'in_progress' ? 'in-progress' : value;
                const costEntry = costs?.by_status?.find((s) => s.status === statusKey);
                return (
                  <div className="report-maintenance-card" key={value}>
                    <span className={'status ' + tone}>{label}</span>
                    <strong>{report.maintenances[value]}</strong>
                    <span>phiếu{costEntry ? ` • ${formatVnd(costEntry.total_cost)}` : ''}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <p className="muted-text">
            Cập nhật lúc {new Date(report.generated_at).toLocaleString('vi-VN')}. Chọn tải lại để lấy số liệu mới nhất.
          </p>
        </>
      )}
    </div>
  );
}
