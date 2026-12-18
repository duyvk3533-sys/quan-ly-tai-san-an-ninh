import useDialogFocus from '../hooks/useDialogFocus';
import { useEffect, useState } from 'react';
import api, { getApiError } from '../services/api';
import { hasRole } from '../services/auth';

const blank = { code: '', name: '', description: '', maintenance_interval_days: '' };
export default function CategoriesPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const canManage = hasRole('admin');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.get('/categories', { signal: controller.signal }).then(({ data }) => setItems(data))
      .catch((err) => { if (!controller.signal.aborted) setError(getApiError(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);
  function edit(item) {
    setEditing(item?.id ?? null);
    setForm(item ? { code: item.code, name: item.name, description: item.description || '',
      maintenance_interval_days: item.maintenance_interval_days ?? '' } : { ...blank });
    setFormError(''); setOpen(true);
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setFormError(''); setNotice('');
    const body = { ...form, code: form.code.trim(), name: form.name.trim(),
      maintenance_interval_days: form.maintenance_interval_days === '' ? null : Number(form.maintenance_interval_days) };
    try {
      if (editing) await api.put('/categories/' + editing, body);
      else await api.post('/categories', body);
      setOpen(false); setNotice('Đã lưu danh mục.'); setRefresh((v) => v + 1);
    } catch (err) { setFormError(getApiError(err)); }
    finally { setBusy(false); }
  }
  async function remove(item) {
    if (busy || !window.confirm('Xóa danh mục "' + item.name + '"?')) return;
    setBusy(true); setError(''); setNotice('');
    try { await api.delete('/categories/' + item.id); setNotice('Đã xóa danh mục.'); setRefresh((v) => v + 1); }
    catch (err) { setError(getApiError(err)); }
    finally { setBusy(false); }
  }
  useDialogFocus(open, busy, () => setOpen(false));
  return <div className="panel">
    <div className="panel-header"><div><p className="eyebrow">Thiết bị an ninh</p><h2>Danh mục thiết bị</h2></div>
      {canManage && <button className="primary-button" disabled={busy} onClick={() => edit(null)}>+ Thêm danh mục</button>}</div>
    {error && <div role="alert" className="feedback feedback-error">{error} <button onClick={() => setRefresh((v) => v + 1)}>Thử lại</button></div>}
    {notice && <p role="status" className="feedback feedback-success">{notice}</p>}
    {loading ? <p role="status">Đang tải danh mục...</p> : <div className="table-wrap"><table className="data-table">
      <thead><tr><th>Mã</th><th>Tên danh mục</th><th>Mô tả</th><th>Chu kỳ bảo trì</th><th>Hành động</th></tr></thead>
      <tbody>{items.map((item) => <tr key={item.id}><td>{item.code}</td><td>{item.name}</td><td>{item.description || '—'}</td>
        <td>{item.maintenance_interval_days ? item.maintenance_interval_days + ' ngày' : 'Chưa thiết lập'}</td>
        <td>{canManage ? <div className="row-actions"><button className="table-button ghost-button" disabled={busy} onClick={() => edit(item)}>Sửa</button>
          <button className="table-button danger-button" disabled={busy} onClick={() => remove(item)}>Xóa</button></div> : <span className="muted-text">Chỉ xem</span>}</td></tr>)}
        {!items.length && <tr><td colSpan="5">Chưa có danh mục.</td></tr>}</tbody>
    </table></div>}
    {open && <div className="modal-overlay"><section className="modal-box" role="dialog" aria-modal="true" aria-labelledby="category-title">
      <div className="panel-header"><h2 id="category-title">{editing ? 'Cập nhật danh mục' : 'Thêm danh mục'}</h2>
        <button className="icon-button" aria-label="Đóng" disabled={busy} onClick={() => setOpen(false)}>✕</button></div>
      <form className="asset-form" onSubmit={save}><fieldset disabled={busy}>
        {formError && <p role="alert" className="feedback feedback-error">{formError}</p>}
        <label>Mã danh mục<input autoFocus required maxLength="50" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label>
        <label>Tên danh mục<input required maxLength="100" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label>Chu kỳ bảo trì (ngày)<input type="number" min="1" max="2147483647" step="1" value={form.maintenance_interval_days}
          onChange={(e) => setForm({ ...form, maintenance_interval_days: e.target.value })} /></label>
        <label>Mô tả<textarea maxLength="16000" rows="3" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <div className="modal-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => setOpen(false)}>Hủy</button>
          <button className="primary-button" disabled={busy} type="submit">{busy ? 'Đang lưu...' : 'Lưu danh mục'}</button></div>
      </fieldset></form>
    </section></div>}
  </div>;
}
