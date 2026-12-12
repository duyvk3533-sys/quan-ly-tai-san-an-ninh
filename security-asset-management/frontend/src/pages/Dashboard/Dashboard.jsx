import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { getApiError } from '../../services/api';

const labels = { active: 'Hoạt động', maintenance: 'Bảo trì', broken: 'Hỏng' };
const tones = { active: 'success', maintenance: 'warning', broken: 'danger' };

export default function Dashboard() {
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.get('/assets', { signal: controller.signal })
      .then(({ data }) => setAssets(data))
      .catch((err) => { if (!controller.signal.aborted) setError(getApiError(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);
  const stats = useMemo(() => [
    ['Tổng tài sản', assets.length, 'primary'],
    ['Đang hoạt động', assets.filter((a) => a.status === 'active').length, ''],
    ['Bảo trì', assets.filter((a) => a.status === 'maintenance').length, 'warning'],
    ['Hỏng', assets.filter((a) => a.status === 'broken').length, 'danger'],
  ], [assets]);
  return <div className="dashboard-page">
    <div className="overview-banner">
      <div><p className="eyebrow">Bảng điều khiển</p><h2>Hệ thống quản lý tài sản an ninh</h2>
        <p className="banner-text">Theo dõi thiết bị, mã QR và lịch bảo trì từ dữ liệu hiện tại.</p></div>
      <Link className="primary-button" to="/assets">Quản lý tài sản</Link>
    </div>
    {error ? <div role="alert" className="feedback feedback-error">{error} <button onClick={() => setReload((v) => v + 1)}>Thử lại</button></div> :
      loading ? <p role="status">Đang tải dữ liệu...</p> : <>
        <div className="stats-grid">{stats.map(([label, value, tone]) =>
          <div className={'stat-card ' + tone} key={label}><span>{label}</span><strong>{value}</strong><small>Dữ liệu hiện tại</small></div>)}</div>
        <div className="panel"><div className="panel-header"><h2>Tài sản mới thêm</h2><Link to="/assets">Xem tất cả</Link></div>
          {assets.length === 0 ? <p>Chưa có tài sản.</p> :
            <div className="table-wrap"><table className="data-table"><thead><tr><th>Mã TS</th><th>Tên thiết bị</th><th>Danh mục</th><th>Trạng thái</th></tr></thead>
              <tbody>{assets.slice(0, 10).map((a) => <tr key={a.id}>
                <td><Link to={'/assets?asset_id=' + a.id}>{a.asset_code}</Link></td><td>{a.name}</td><td>{a.category}</td>
                <td><span className={'status status-' + tones[a.status]}>{labels[a.status]}</span></td>
              </tr>)}</tbody></table></div>}
        </div>
      </>}
  </div>;
}
