import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Dashboard from './pages/Dashboard/Dashboard';
import AssetsPage from './pages/AssetsPage';
import CategoriesPage from './pages/CategoriesPage';
import ScannerPage from './pages/ScannerPage';
import MaintenancePage from './pages/MaintenancePage';
import QrPrintPage from './pages/QrPrintPage';
import ReportsPage from './pages/ReportsPage';
import UsersPage from './pages/UsersPage';
import LoginPage from './pages/LoginPage';
import { clearAuth, getAuth, roleLabel } from './services/auth';

const navItems = [
  { to: '/', label: 'Tổng quan', icon: '🏠', roles: ['admin', 'technician', 'staff'] },
  { to: '/categories', label: 'Danh mục thiết bị', icon: '📂', roles: ['admin'] },
  { to: '/assets', label: 'Quản lý Tài sản', icon: '📦', roles: ['admin', 'technician', 'staff'] },
  { to: '/scan', label: 'Quét QR', icon: '📷', roles: ['admin', 'technician', 'staff'] },
  { to: '/maintenance', label: 'Nhật ký bảo trì', icon: '🛠️', roles: ['admin', 'technician'] },
  { to: '/reports', label: 'Báo cáo', icon: '📊', roles: ['admin', 'technician'] },
  { to: '/users', label: 'Quản lý tài khoản', icon: '👤', roles: ['admin'] },
];

function RequireRole({ role, allowed, children }) {
  if (!allowed.includes(role)) {
    return (
      <div className="panel" role="alert">
        <h2>Không có quyền truy cập</h2>
        <p className="muted-text">
          Vai trò <strong>{roleLabel(role)}</strong> không được phép truy cập chức năng này.
        </p>
        <NavLink className="primary-button" style={{ display: 'inline-block', textDecoration: 'none', marginTop: 8 }} to="/">
          Về trang Tổng quan
        </NavLink>
      </div>
    );
  }
  return children;
}

function Layout() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [auth, setAuthState] = useState(() => getAuth());

  useEffect(() => {
    const sync = () => setAuthState(getAuth());
    window.addEventListener('security-asset:auth-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('security-asset:auth-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  if (pathname === '/login') {
    return auth ? <Navigate to="/" replace /> : <LoginPage />;
  }

  if (!auth) {
    return <Navigate to="/login" replace state={{ from: pathname + search }} />;
  }

  const user = auth.user;
  const visibleNav = navItems.filter((item) => item.roles.includes(user.role));
  const isQrPrint = /^\/assets\/[^/]+\/qr\/print\/?$/.test(pathname);
  const title = isQrPrint ? 'In mã QR' : navItems.find((item) => item.to === pathname)?.label || 'Không tìm thấy trang';

  function handleLogout() {
    clearAuth();
    navigate('/login', { replace: true });
  }

  return (
    <div className={isQrPrint ? 'app-shell qr-print-shell' : 'app-shell'}>
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">S</span>Tài sản An ninh</div>
        <nav className="nav-menu" aria-label="Điều hướng chính">
          {visibleNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => 'nav-item ' + (isActive ? 'nav-item-active' : '')}
            >
              <span aria-hidden="true">{item.icon}</span>{item.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="user-pill">
            <span className="user-avatar">{(user.full_name || user.username || 'U').charAt(0).toUpperCase()}</span>
            <div>
              <strong>{user.full_name || user.username}</strong>
              <small>{roleLabel(user.role)}</small>
            </div>
          </div>
          <button type="button" className="logout-button" onClick={handleLogout}>
            Đăng xuất
          </button>
        </div>
      </aside>
      <main className="main-panel">
        <header className="topbar">
          <div>
            <p className="eyebrow">Hệ thống</p>
            <h1>{title}</h1>
          </div>
          <span className="status status-success">{roleLabel(user.role)}</span>
        </header>
        <div className="content-area">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/categories" element={<RequireRole role={user.role} allowed={['admin']}><CategoriesPage /></RequireRole>} />
            <Route path="/assets" element={<AssetsPage />} />
            <Route path="/assets/:id/qr/print" element={<QrPrintPage />} />
            <Route path="/scan" element={<ScannerPage />} />
            <Route path="/maintenance" element={<RequireRole role={user.role} allowed={['admin', 'technician']}><MaintenancePage /></RequireRole>} />
            <Route path="/reports" element={<RequireRole role={user.role} allowed={['admin', 'technician']}><ReportsPage /></RequireRole>} />
            <Route path="/users" element={<RequireRole role={user.role} allowed={['admin']}><UsersPage /></RequireRole>} />
            <Route path="*" element={<div className="panel"><h2>Không tìm thấy trang</h2><NavLink to="/">Về tổng quan</NavLink></div>} />
          </Routes>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return <BrowserRouter><Layout /></BrowserRouter>;
}
