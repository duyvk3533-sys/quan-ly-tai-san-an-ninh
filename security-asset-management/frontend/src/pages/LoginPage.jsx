import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api, { getApiError } from '../services/api';
import { setAuth } from '../services/auth';

const demoAccounts = [
  { username: 'admin', label: 'Quản trị viên (admin)', desc: 'Toàn quyền: 6 mục, thêm/sửa/xóa, giá mua & xuất CSV' },
  { username: 'tech_nguyena', label: 'Kỹ thuật viên (tech_nguyena)', desc: '5 mục: lập/cập nhật bảo trì & xem báo cáo (ẩn danh mục, không xuất CSV)' },
  { username: 'staff_guard1', label: 'Nhân viên bảo vệ (staff_guard1)', desc: '3 mục: Tổng quan, xem Tài sản (ẩn giá mua) & Quét QR' },
];

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || '/';

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/auth/login', {
        username: username.trim(),
        password,
      });
      setAuth(data);
      navigate(from, { replace: true });
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setBusy(false);
    }
  }

  function pickDemo(user) {
    setUsername(user);
    setPassword('SecurityDemo2026!');
    setError('');
  }

  return (
    <div className="login-shell">
      <section className="login-card" aria-labelledby="login-heading">
        <div className="login-brand">
          <span className="brand-mark">S</span>
          <div>
            <p className="eyebrow">Hệ thống quản lý</p>
            <h1 id="login-heading">Tài sản &amp; Thiết bị An ninh</h1>
          </div>
        </div>

        <p className="muted-text">Đăng nhập để tiếp tục sử dụng hệ thống theo vai trò của bạn.</p>

        <form className="asset-form" onSubmit={handleSubmit}>
          {error && <div role="alert" className="feedback feedback-error">{error}</div>}
          <label>
            Tên đăng nhập
            <input
              type="text"
              autoComplete="username"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={busy}
            />
          </label>
          <label>
            Mật khẩu
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
            />
          </label>
          <button type="submit" className="primary-button" disabled={busy}>
            {busy ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </button>
        </form>

        <div className="demo-accounts">
          <p className="eyebrow">Tài khoản thử nghiệm (mật khẩu: SecurityDemo2026!)</p>
          <div className="demo-list">
            {demoAccounts.map((acc) => (
              <button
                key={acc.username}
                type="button"
                className="demo-item"
                onClick={() => pickDemo(acc.username)}
              >
                <strong>{acc.label}</strong>
                <small>{acc.desc}</small>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
