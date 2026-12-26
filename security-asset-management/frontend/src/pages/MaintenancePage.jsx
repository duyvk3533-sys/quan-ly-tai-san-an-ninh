import { useEffect, useRef, useState } from 'react';
import api, { getApiError } from '../services/api';
import { hasRole } from '../services/auth';
import useDialogFocus from '../hooks/useDialogFocus';

const statusLabels = {
  pending: 'Chờ xử lý',
  'in-progress': 'Đang xử lý',
  done: 'Hoàn tất',
};

const typeLabels = {
  routine: 'Bảo trì định kỳ',
  repair: 'Sửa chữa',
  inspection: 'Kiểm tra',
  replacement: 'Thay thế',
};

const blankForm = () => ({
  maintenance_code: '',
  asset_id: '',
  title: '',
  maintenance_type: 'routine',
  scheduled_date: '',
  completed_date: '',
  status: 'pending',
  cost: '0',
  service_provider: '',
  notes: '',
  result: '',
});

const optionalText = (value) => value.trim() || null;
const formatMoney = (value) => Number(value).toLocaleString('vi-VN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
}) + ' ₫';

function Status({ value }) {
  return <span className={`status ${value === 'done' ? 'status-success' : value === 'pending' ? 'status-warning' : 'status-default'}`}>
    {statusLabels[value] || value}
  </span>;
}

export default function MaintenancePage() {
  const [logs, setLogs] = useState([]);
  const [assets, setAssets] = useState([]);
  const [assetFilter, setAssetFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [assetError, setAssetError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [notice, setNotice] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingTechId, setEditingTechId] = useState(null);
  const [form, setForm] = useState(blankForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const submitController = useRef(null);
  const savingRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setAssetsLoading(true);
    setAssetError('');
    api.get('/assets', { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setAssets(data);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setAssetError(getApiError(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setAssetsLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setListError('');
    const params = {};
    if (assetFilter) params.asset_id = assetFilter;
    if (statusFilter) params.status = statusFilter;
    api.get('/maintenances', { params, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setLogs(data);
        setSelectedId((current) => data.some((item) => item.id === current) ? current : data[0]?.id ?? null);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setListError(getApiError(error));
          setLogs([]);
          setSelectedId(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [assetFilter, statusFilter, revision]);

  useEffect(() => {
    const controller = new AbortController();
    setDetail(null);
    setDetailError('');
    if (selectedId === null) {
      setDetailLoading(false);
      return () => controller.abort();
    }
    setDetailLoading(true);
    api.get(`/maintenances/${selectedId}`, { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setDetail(data);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setDetailError(getApiError(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false);
      });
    return () => controller.abort();
  }, [selectedId, revision]);

  useEffect(() => () => submitController.current?.abort(), []);

  useDialogFocus(showForm, saving, () => setShowForm(false));

  const openForm = () => {
    setEditingId(null);
    setEditingTechId(null);
    setForm({ ...blankForm(), asset_id: assetFilter });
    setFormError('');
    setNotice('');
    setShowForm(true);
  };

  const openEdit = (item, markDone = false) => {
    const today = new Date().toISOString().slice(0, 10);
    const nextStatus = markDone ? 'done' : item.status;
    setEditingId(item.id);
    setEditingTechId(item.technician_id ?? null);
    setForm({
      maintenance_code: item.maintenance_code,
      asset_id: String(item.asset_id),
      title: item.title,
      maintenance_type: item.maintenance_type,
      scheduled_date: item.scheduled_date || '',
      completed_date: nextStatus === 'done' ? (item.completed_date || today) : '',
      status: nextStatus,
      cost: String(item.cost ?? '0.00'),
      notes: item.notes || '',
      service_provider: item.service_provider || '',
      result: item.result || '',
    });
    setFormError('');
    setNotice('');
    setShowForm(true);
  };

  const deleteMaintenance = async (item) => {
    if (saving || !window.confirm(`Xóa phiếu bảo trì "${item.maintenance_code}"?`)) return;
    setSaving(true);
    setListError('');
    setNotice('');
    try {
      await api.delete(`/maintenances/${item.id}`);
      setSelectedId(null);
      setRevision((v) => v + 1);
      setNotice(`Đã xóa phiếu ${item.maintenance_code}.`);
    } catch (error) {
      setListError(getApiError(error));
    } finally {
      setSaving(false);
    }
  };

  const changeField = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({
      ...current,
      [name]: value,
      ...(name === 'status' && value !== 'done' ? { completed_date: '' } : {}),
    }));
  };

  const createMaintenance = async (event) => {
    event.preventDefault();
    if (savingRef.current) return;
    const code = form.maintenance_code.trim();
    const title = form.title.trim();
    if (!code || !title) {
      setFormError('Mã phiếu và tiêu đề không được chỉ chứa khoảng trắng.');
      return;
    }
    if (!/^\d{1,13}(\.\d{1,2})?$/.test(form.cost.trim())) {
      setFormError('Chi phí phải không âm, tối đa 13 chữ số nguyên và 2 chữ số thập phân.');
      return;
    }
    const controller = new AbortController();
    submitController.current = controller;
    savingRef.current = true;
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        maintenance_code: code,
        asset_id: Number(form.asset_id),
        technician_id: editingId ? editingTechId : null,
        title,
        maintenance_type: form.maintenance_type,
        scheduled_date: form.scheduled_date,
        completed_date: form.status === 'done' ? form.completed_date : null,
        status: form.status,
        cost: form.cost.trim(),
        notes: optionalText(form.notes),
        service_provider: optionalText(form.service_provider),
        result: optionalText(form.result),
      };
      const { data } = editingId
        ? await api.put(`/maintenances/${editingId}`, payload, { signal: controller.signal })
        : await api.post('/maintenances', payload, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setShowForm(false);
      if (!editingId) {
        setAssetFilter('');
        setStatusFilter('');
      }
      setSelectedId(data.id);
      setRevision((value) => value + 1);
      setNotice(editingId
        ? `Đã cập nhật phiếu ${data.maintenance_code}.`
        : `Đã tạo phiếu ${data.maintenance_code} cho tài sản ${data.asset_code}.`);
    } catch (error) {
      if (!controller.signal.aborted) setFormError(getApiError(error));
    } finally {
      savingRef.current = false;
      if (!controller.signal.aborted) setSaving(false);
    }
  };

  return (
    <div className="asset-page">
      <section className="panel panel-compact" aria-labelledby="maintenance-heading">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Bảo trì</p>
            <h2 id="maintenance-heading">Nhật ký bảo trì</h2>
          </div>
          {hasRole('admin', 'technician') && (
            <button type="button" className="primary-button" onClick={openForm} disabled={assetsLoading || !!assetError || assets.length === 0}>
              + Tạo lịch
            </button>
          )}
        </div>

        {notice && <p role="status" className="feedback feedback-success">{notice}</p>}
        {assetError && <p role="alert" className="feedback feedback-error">Không tải được danh sách tài sản: {assetError}</p>}
        {!assetsLoading && !assetError && assets.length === 0 && <p className="muted-text">Cần thêm tài sản trước khi tạo phiếu bảo trì.</p>}

        <div className="filter-row">
          <label>
            Tài sản
            <select className="search-input" value={assetFilter} onChange={(event) => setAssetFilter(event.target.value)} disabled={assetsLoading}>
              <option value="">Tất cả tài sản</option>
              {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.asset_code} — {asset.name}</option>)}
            </select>
          </label>
          <label>
            Trạng thái phiếu
            <select className="search-input" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">Tất cả trạng thái</option>
              {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <button type="button" className="secondary-button" onClick={() => setRevision((value) => value + 1)} disabled={loading}>Tải lại</button>
        </div>

        {loading && <p role="status" className="muted-text">Đang tải phiếu bảo trì…</p>}
        {listError && <p role="alert" className="feedback feedback-error">{listError}</p>}
        {!loading && !listError && logs.length === 0 && <p role="status" className="muted-text">Không có phiếu bảo trì phù hợp bộ lọc.</p>}
        {!loading && !listError && logs.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Mã phiếu</th><th>Tài sản / Công việc</th><th>Ngày dự kiến</th><th>Trạng thái</th><th>Chi tiết</th></tr></thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id} className={selectedId === log.id ? 'selected-row' : ''}>
                    <td>{log.maintenance_code}</td>
                    <td><strong>{log.asset_code}</strong><br />{log.title}</td>
                    <td>{log.scheduled_date}</td>
                    <td><Status value={log.status} /></td>
                    <td><button type="button" className="table-button ghost-button" onClick={() => setSelectedId(log.id)} aria-label={`Xem phiếu ${log.maintenance_code}`}>Xem</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel detail-panel" aria-label="Chi tiết phiếu bảo trì" aria-busy={detailLoading}>
        <div className="panel-header">
          <h2>Chi tiết phiếu</h2>
          {detail && (
            <div className="row-actions" style={{ flexWrap: 'wrap' }}>
              {hasRole('admin', 'technician') && detail.status !== 'done' && (
                <button type="button" className="primary-button" disabled={saving} onClick={() => openEdit(detail, true)}>Hoàn tất</button>
              )}
              {hasRole('admin', 'technician') && (
                <button type="button" className="secondary-button" disabled={saving} onClick={() => openEdit(detail, false)}>Sửa</button>
              )}
              {hasRole('admin') && (
                <button type="button" className="table-button danger-button" disabled={saving} onClick={() => deleteMaintenance(detail)}>Xóa</button>
              )}
            </div>
          )}
        </div>
        {detailLoading && <p role="status" className="muted-text">Đang tải chi tiết…</p>}
        {detailError && <p role="alert" className="feedback feedback-error">{detailError}</p>}
        {!detailLoading && !detailError && !detail && <p className="muted-text">Chọn một phiếu để xem chi tiết.</p>}
        {detail && (
          <>
            <h3>{detail.maintenance_code} — {detail.title}</h3>
            <div className="detail-grid">
              <div><span>Tài sản</span><strong>{detail.asset_code} — {detail.asset_name}</strong></div>
              <div><span>Kỹ thuật viên</span><strong>{detail.technician_name || 'Chưa phân công'}</strong></div>
              <div><span>Loại bảo trì</span><strong>{typeLabels[detail.maintenance_type] || detail.maintenance_type}</strong></div>
              <div><span>Trạng thái</span><Status value={detail.status} /></div>
              <div><span>Ngày dự kiến</span><strong>{detail.scheduled_date}</strong></div>
              <div><span>Ngày hoàn thành</span><strong>{detail.completed_date || 'Chưa hoàn thành'}</strong></div>
              <div><span>Chi phí</span><strong>{formatMoney(detail.cost)}</strong></div>
              <div><span>Đơn vị thực hiện</span><strong>{detail.service_provider || 'Chưa cập nhật'}</strong></div>
            </div>
            <div className="detail-description"><h3>Ghi chú</h3><p style={{ whiteSpace: 'pre-wrap' }}>{detail.notes || 'Chưa có ghi chú.'}</p></div>
            <div className="detail-description"><h3>Kết quả</h3><p style={{ whiteSpace: 'pre-wrap' }}>{detail.result || 'Chưa có kết quả.'}</p></div>
          </>
        )}
      </section>

      {showForm && (
        <div className="modal-overlay" onClick={() => { if (!saving) setShowForm(false); }}>
          <div className="modal-box" role="dialog" aria-modal="true" aria-labelledby="maintenance-form-title" onClick={(event) => event.stopPropagation()}>
            <div className="panel-header">
              <div><p className="eyebrow">Bảo trì</p><h2 id="maintenance-form-title">{editingId ? 'Cập nhật phiếu bảo trì' : 'Tạo phiếu bảo trì'}</h2></div>
              <button type="button" className="icon-button" aria-label="Đóng form bảo trì" onClick={() => setShowForm(false)} disabled={saving}>✕</button>
            </div>
            <form className="asset-form" onSubmit={createMaintenance} aria-busy={saving}>
              {formError && <p role="alert" className="feedback feedback-error">{formError}</p>}
              <div className="field-grid">
                <label>Mã phiếu<input name="maintenance_code" value={form.maintenance_code} onChange={changeField} required maxLength={50} disabled={saving} /></label>
                <label>Tiêu đề<input name="title" value={form.title} onChange={changeField} required maxLength={255} disabled={saving} /></label>
                <label>Tài sản<select name="asset_id" value={form.asset_id} onChange={changeField} required disabled={saving}>
                  <option value="">Chọn tài sản</option>
                  {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.asset_code} — {asset.name}</option>)}
                </select></label>
                <label>Loại bảo trì<select name="maintenance_type" value={form.maintenance_type} onChange={changeField} disabled={saving}>
                  {Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select></label>
                <label>Ngày dự kiến<input type="date" name="scheduled_date" value={form.scheduled_date} onChange={changeField} required disabled={saving} /></label>
                <label>Trạng thái<select name="status" value={form.status} onChange={changeField} disabled={saving}>
                  {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select></label>
                {form.status === 'done' && <label>Ngày hoàn thành<input type="date" name="completed_date" value={form.completed_date} onChange={changeField} required disabled={saving} /></label>}
                <label>Chi phí (VND)<input type="number" name="cost" value={form.cost} onChange={changeField} min="0" max="9999999999999.99" step="0.01" required disabled={saving} /></label>
                <label>Đơn vị thực hiện<input name="service_provider" value={form.service_provider} onChange={changeField} maxLength={150} disabled={saving} /></label>
              </div>
              <p className="muted-text">Phiếu mới chưa phân công kỹ thuật viên. Tạo phiếu không tự đổi trạng thái tài sản.</p>
              <label>Ghi chú<textarea name="notes" value={form.notes} onChange={changeField} maxLength={16000} rows={3} disabled={saving} /></label>
              <label>Kết quả<textarea name="result" value={form.result} onChange={changeField} maxLength={16000} rows={3} disabled={saving} /></label>
              <div className="modal-actions">
                <button type="button" className="secondary-button" onClick={() => setShowForm(false)} disabled={saving}>Hủy</button>
                <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Đang lưu…' : (editingId ? 'Lưu thay đổi' : 'Tạo phiếu')}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
