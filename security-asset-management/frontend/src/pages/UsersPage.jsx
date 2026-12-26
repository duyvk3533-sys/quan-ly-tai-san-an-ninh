import { useEffect, useState } from 'react';
import api, { getApiError } from '../services/api';
import { getUser, roleLabel } from '../services/auth';
import useDialogFocus from '../hooks/useDialogFocus';

const blankForm = {
  username: '',
  full_name: '',
  email: '',
  password: '',
  role: 'staff',
  department: '',
  phone: '',
  is_active: true,
};

export default function UsersPage() {
  const currentUser = getUser();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);

  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(blankForm);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.get('/users', { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setUsers(data); })
      .catch((err) => { if (!controller.signal.aborted) setError(getApiError(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);

  useDialogFocus(open, busy, () => setOpen(false));

  function openModal(item) {
    setEditingId(item?.id ?? null);
    setForm(item ? {
      username: item.username,
      full_name: item.full_name,
      email: item.email,
      password: '',
      role: item.role,
      department: item.department || '',
      phone: item.phone || '',
      is_active: item.is_active,
    } : { ...blankForm });
    setFormError('');
    setNotice('');
    setOpen(true);
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError('');
    setNotice('');
    const payload = {
      username: form.username.trim(),
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      role: form.role,
      department: form.department.trim() || null,
      phone: form.phone.trim() || null,
      is_active: Boolean(form.is_active),
    };
    if (!editingId || form.password.trim() !== '') {
      payload.password = form.password;
    }
    try {
      if (editingId) {
        await api.put(`/users/${editingId}`, payload);
        setNotice(`Đã cập nhật tài khoản ${payload.username}.`);
      } else {
        await api.post('/users', payload);
        setNotice(`Đã tạo tài khoản ${payload.username}.`);
      }
      setOpen(false);
      setRevision((v) => v + 1);
    } catch (err) {
      setFormError(getApiError(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggleLock(user) {
    const action = user.is_active ? 'lock' : 'unlock';
    const verb = user.is_active ? 'khóa' : 'mở khóa';
    if (busy || !window.confirm(`Bạn có chắc muốn ${verb} tài khoản "${user.username}"?`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.put(`/users/${user.id}/${action}`);
      setNotice(`Đã ${verb} tài khoản ${user.username}.`);
      setRevision((v) => v + 1);
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Quản trị hệ thống</p>
          <h2>Quản lý tài khoản người dùng</h2>
        </div>
        <button type="button" className="primary-button" disabled={busy} onClick={() => openModal(null)}>
          + Thêm tài khoản
        </button>
      </div>

      {error && (
        <div role="alert" className="feedback feedback-error">
          {error} <button type="button" onClick={() => setRevision((v) => v + 1)}>Thử lại</button>
        </div>
      )}
      {notice && <p role="status" className="feedback feedback-success">{notice}</p>}

      {loading ? (
        <p role="status" className="muted-text">Đang tải danh sách tài khoản...</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tài khoản</th>
                <th>Họ tên</th>
                <th>Email</th>
                <th>Vai trò</th>
                <th>Phòng ban</th>
                <th>Trạng thái</th>
                <th>Hành động</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td><strong>{user.username}</strong></td>
                  <td>{user.full_name}</td>
                  <td>{user.email}</td>
                  <td><span className="status status-default">{roleLabel(user.role)}</span></td>
                  <td>{user.department || '—'}</td>
                  <td>
                    <span className={'status ' + (user.is_active ? 'status-success' : 'status-danger')}>
                      {user.is_active ? 'Hoạt động' : 'Đã khóa'}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="table-button ghost-button" disabled={busy} onClick={() => openModal(user)}>
                        Sửa
                      </button>
                      {currentUser?.id !== user.id && (
                        <button
                          type="button"
                          className={'table-button ' + (user.is_active ? 'danger-button' : 'ghost-button')}
                          disabled={busy}
                          onClick={() => toggleLock(user)}
                        >
                          {user.is_active ? 'Khóa' : 'Mở khóa'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!users.length && <tr><td colSpan="7">Chưa có tài khoản nào.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {open && (
        <div className="modal-overlay" onClick={() => { if (!busy) setOpen(false); }}>
          <section className="modal-box" role="dialog" aria-modal="true" aria-labelledby="user-modal-title" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 id="user-modal-title">{editingId ? 'Cập nhật tài khoản' : 'Thêm tài khoản mới'}</h2>
              <button type="button" className="icon-button" aria-label="Đóng" disabled={busy} onClick={() => setOpen(false)}>✕</button>
            </div>
            <form className="asset-form" onSubmit={save}>
              <fieldset disabled={busy}>
                {formError && <p role="alert" className="feedback feedback-error">{formError}</p>}
                <div className="field-grid">
                  <label>
                    Tên đăng nhập
                    <input required maxLength={50} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
                  </label>
                  <label>
                    Họ tên
                    <input required maxLength={150} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
                  </label>
                  <label>
                    Email
                    <input type="email" required maxLength={150} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                  </label>
                  <label>
                    Vai trò
                    <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                      <option value="admin">Quản trị viên (admin)</option>
                      <option value="technician">Kỹ thuật viên (technician)</option>
                      <option value="staff">Nhân viên (staff)</option>
                    </select>
                  </label>
                  <label>
                    {editingId ? 'Mật khẩu mới (để trống nếu giữ nguyên)' : 'Mật khẩu (tối thiểu 8 ký tự)'}
                    <input
                      type="password"
                      required={!editingId}
                      minLength={8}
                      maxLength={72}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                    />
                  </label>
                  <label>
                    Phòng ban
                    <input maxLength={100} value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
                  </label>
                  <label>
                    Số điện thoại
                    <input maxLength={20} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                  </label>
                </div>
                <div className="modal-actions">
                  <button type="button" className="secondary-button" disabled={busy} onClick={() => setOpen(false)}>Hủy</button>
                  <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu tài khoản'}</button>
                </div>
              </fieldset>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
