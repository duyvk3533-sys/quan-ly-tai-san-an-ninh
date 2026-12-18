import AssetQrActions from '../components/AssetQrActions';
import useDialogFocus from '../hooks/useDialogFocus';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { authedUrl, getApiError } from '../services/api';
import { hasRole } from '../services/auth';

const statusLabels = { active: 'Hoạt động', maintenance: 'Bảo trì', broken: 'Hỏng' };
const tones = { active: 'success', maintenance: 'warning', broken: 'danger' };
const fields = [
  ['asset_code', 'Mã tài sản', 'text', 50], ['name', 'Tên thiết bị', 'text', 255],
  ['location', 'Vị trí', 'text', 255], ['serial', 'Số serial', 'text', 100],
  ['manufacturer', 'Hãng sản xuất', 'text', 150], ['model', 'Model', 'text', 100],
  ['supplier', 'Nhà cung cấp', 'text', 150], ['purchase_price', 'Giá mua (VND)', 'number'],
  ['purchase_date', 'Ngày mua', 'date'], ['warranty', 'Bảo hành', 'text', 100],
  ['warranty_expiry_date', 'Ngày hết bảo hành', 'date'],
];
const blank = { asset_code: '', name: '', category_id: '', status: 'active', assigned_user_id: null,
  location: '', serial: '', manufacturer: '', model: '', supplier: '', purchase_price: '',
  purchase_date: '', warranty: '', warranty_expiry_date: '', description: '' };
function toForm(asset) {
  return Object.fromEntries(Object.keys(blank).map((key) => [key, asset[key] ?? blank[key]]));
}
function toRequest(form) {
  const data = { ...form, asset_code: form.asset_code.trim(), name: form.name.trim(),
    category_id: Number(form.category_id) };
  for (const key of Object.keys(data)) {
    if (data[key] === '' && !['asset_code', 'name'].includes(key)) data[key] = null;
  }
  return data;
}
export default function AssetsPage() {
  const [params, setParams] = useSearchParams();
  const [assets, setAssets] = useState([]);
  const [categories, setCategories] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [categoryError, setCategoryError] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blank);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [qrError, setQrError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setCategoryError('');
    api.get('/categories', { signal: controller.signal }).then(({ data }) => setCategories(data))
      .catch((err) => { if (!controller.signal.aborted) setCategoryError(getApiError(err)); });
    return () => controller.abort();
  }, [refresh]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    api.get('/assets', { signal: controller.signal,
      params: { category_id: categoryFilter || undefined, status: statusFilter || undefined } })
      .then(({ data }) => setAssets(data))
      .catch((err) => { if (!controller.signal.aborted) setError(getApiError(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [categoryFilter, statusFilter, refresh]);
  const filtered = useMemo(() => assets.filter((item) => [item.asset_code, item.name, item.category]
    .some((value) => value?.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')))), [assets, search]);
  const selected = filtered.find((a) => String(a.id) === params.get('asset_id')) || filtered[0] || null;
  useEffect(() => setQrError(false), [selected?.id, selected?.asset_code, refresh]);
  function edit(asset) {
    setEditing(asset?.id ?? null);
    setForm(asset ? toForm(asset) : { ...blank, category_id: categories[0]?.id ?? '' });
    setFormError(''); setOpen(true);
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    if (form.warranty_expiry_date && form.purchase_date && form.warranty_expiry_date < form.purchase_date) {
      setFormError('Ngày hết bảo hành không được trước ngày mua.'); return;
    }
    setBusy(true); setFormError(''); setNotice('');
    try {
      const { data } = editing ? await api.put('/assets/' + editing, toRequest(form)) : await api.post('/assets', toRequest(form));
      setCategoryFilter(''); setStatusFilter(''); setSearch('');
      setParams({ asset_id: String(data.id) }); setOpen(false);
      setNotice('Đã lưu tài sản.'); setRefresh((v) => v + 1);
    } catch (err) { setFormError(getApiError(err)); }
    finally { setBusy(false); }
  }
  async function remove(asset) {
    if (busy || !window.confirm('Xóa tài sản "' + asset.asset_code + '"?')) return;
    setBusy(true); setError(''); setNotice('');
    try { await api.delete('/assets/' + asset.id); setNotice('Đã xóa tài sản.'); setRefresh((v) => v + 1); }
    catch (err) { setError(getApiError(err)); }
    finally { setBusy(false); }
  }
  useDialogFocus(open, busy, () => setOpen(false));
  return <div className="asset-page">
    <section className="panel"><div className="panel-header"><h2>Quản lý tài sản</h2>
      {hasRole('admin') && <button className="primary-button" onClick={() => edit(null)} disabled={busy || !categories.length}>+ Thêm tài sản</button>}</div>
      {categoryError && <div role="alert" className="feedback feedback-error">{categoryError} <button type="button" onClick={() => setRefresh((v) => v + 1)}>Tải lại danh mục</button></div>}
      {error && <div role="alert" className="feedback feedback-error">{error} <button onClick={() => setRefresh((v) => v + 1)}>Thử lại</button></div>}
      {notice && <p role="status" className="feedback feedback-success">{notice}</p>}
      <div className="filter-row">
        <label>Tìm tài sản<input className="search-input" placeholder="Mã, tên hoặc danh mục" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <label>Lọc danh mục<select className="search-input" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">Tất cả danh mục</option>{categories.map((c) => <option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
        <label>Lọc trạng thái<select className="search-input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">Tất cả trạng thái</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      {loading ? <p role="status">Đang tải tài sản...</p> : !error && <div className="table-wrap"><table className="data-table">
        <thead><tr><th>Mã TS</th><th>Tên thiết bị</th><th>Danh mục</th><th>Vị trí</th><th>Trạng thái</th><th>Hành động</th></tr></thead>
        <tbody>{filtered.map((a) => <tr key={a.id} className={selected?.id === a.id ? 'selected-row' : ''}>
          <td><button className="text-button" onClick={() => setParams({ asset_id: String(a.id) })}>{a.asset_code}</button></td><td>{a.name}</td><td>{a.category}</td><td>{a.location || '—'}</td>
          <td><span className={'status status-' + tones[a.status]}>{statusLabels[a.status]}</span></td>
          <td>{hasRole('admin') ? <div className="row-actions"><button className="table-button ghost-button" disabled={busy} onClick={() => edit(a)}>Sửa</button>
            <button className="table-button danger-button" disabled={busy} onClick={() => remove(a)}>Xóa</button></div> : <span className="muted-text">Chỉ xem</span>}</td>
        </tr>)}{!filtered.length && <tr><td colSpan="6">Không có tài sản phù hợp.</td></tr>}</tbody>
      </table></div>}
    </section>
    {!loading && !error && selected && <section className="panel detail-panel" aria-label="Chi tiết tài sản">
      <div className="panel-header"><h2>{selected.name}</h2>{hasRole('admin') && <button className="primary-button" disabled={busy} onClick={() => edit(selected)}>Sửa thông tin</button>}</div>
      <div className="detail-grid">
        {[['Mã tài sản', selected.asset_code], ['Danh mục', selected.category], ['Vị trí', selected.location],
          ['Trạng thái', statusLabels[selected.status]], ['Ngày mua', selected.purchase_date], ['Bảo hành', selected.warranty],
          ['Hết bảo hành', selected.warranty_expiry_date], ['Serial', selected.serial], ['Hãng', selected.manufacturer],
          ['Model', selected.model], ['Nhà cung cấp', selected.supplier],
          ...(hasRole('admin') ? [['Giá mua', selected.purchase_price == null ? null : Number(selected.purchase_price).toLocaleString('vi-VN') + ' VND']] : [])]
          .map(([label, value]) => <div key={label}><span>{label}</span><strong>{value ?? 'Chưa cập nhật'}</strong></div>)}
      </div>
      <p>{selected.description || 'Chưa có mô tả.'}</p>
      <div className="qr-section">{qrError ? <p role="alert">Không tải được ảnh QR. Vui lòng thử lại.</p> :
        <img className="asset-qr" src={authedUrl(selected.qr_code_url, 'v=' + encodeURIComponent(selected.updated_at))} alt={'Mã QR của ' + selected.asset_code} onError={() => setQrError(true)} />}
        <div><p>Nội dung QR: <strong>{selected.qr_data}</strong></p>
          <AssetQrActions asset={selected} />
          <p><Link to={'/scan?assetCode=' + encodeURIComponent(selected.asset_code)}>Tra cứu mã này</Link></p>
        </div></div>
    </section>}
    {open && <div className="modal-overlay"><section className="modal-box" role="dialog" aria-modal="true" aria-labelledby="asset-title">
      <div className="panel-header"><h2 id="asset-title">{editing ? 'Cập nhật tài sản' : 'Thêm tài sản'}</h2>
        <button className="icon-button" aria-label="Đóng" disabled={busy} onClick={() => setOpen(false)}>✕</button></div>
      <form className="asset-form" onSubmit={save}><fieldset disabled={busy}>
        {formError && <p role="alert" className="feedback feedback-error">{formError}</p>}
        {editing && <p className="muted-text">Nếu đổi mã tài sản, cần in lại tem QR đã sử dụng.</p>}<div className="field-grid">
          {fields.map(([key, label, type, maxLength]) => <label key={key}>{label}
            <input name={key} type={type} maxLength={maxLength} required={key === 'asset_code' || key === 'name'}
              min={key === 'purchase_price' ? '0' : undefined} max={key === 'purchase_price' ? '9999999999999.99' : undefined}
              step={key === 'purchase_price' ? '0.01' : undefined} autoFocus={key === 'asset_code'}
              value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>)}
          <label>Danh mục<select required value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
            <option value="">Chọn danh mục</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Trạng thái<select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            {Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        </div>
        <label>Mô tả<textarea rows="3" maxLength="16000" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <div className="modal-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => setOpen(false)}>Hủy</button>
          <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu tài sản'}</button></div>
      </fieldset></form>
    </section></div>}
  </div>;
}
