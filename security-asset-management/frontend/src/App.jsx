import { BrowserRouter, Routes, Route, NavLink, useLocation } from 'react-router-dom';
import Dashboard from './pages/Dashboard/Dashboard';
import AssetsPage from './pages/AssetsPage';
import CategoriesPage from './pages/CategoriesPage';
import ScannerPage from './pages/ScannerPage';
import MaintenancePage from './pages/MaintenancePage';
import QrPrintPage from './pages/QrPrintPage';
import ReportsPage from './pages/ReportsPage';

const navItems = [
  { to: '/', label: 'Tổng quan', icon: '🏠' },
  { to: '/categories', label: 'Danh mục thiết bị', icon: '📂' },
  { to: '/assets', label: 'Quản lý Tài sản', icon: '📦' },
  { to: '/scan', label: 'Quét QR', icon: '📷' },
  { to: '/maintenance', label: 'Nhật ký bảo trì', icon: '🛠️' },
  { to: '/reports', label: 'Báo cáo', icon: '📊' },
];
function Layout() {
  const { pathname } = useLocation();
  const isQrPrint = /^\/assets\/[^/]+\/qr\/print\/?$/.test(pathname);
  const title = isQrPrint ? 'In mã QR' : navItems.find((item) => item.to === pathname)?.label || 'Không tìm thấy trang';
  return <div className={isQrPrint ? "app-shell qr-print-shell" : "app-shell"}>
    <aside className="sidebar"><div className="brand"><span className="brand-mark">S</span>Tài sản An ninh</div>
      <nav className="nav-menu" aria-label="Điều hướng chính">{navItems.map((item) =>
        <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => 'nav-item ' + (isActive ? 'nav-item-active' : '')}>
          <span aria-hidden="true">{item.icon}</span>{item.label}
        </NavLink>)}</nav>
      <div className="sidebar-footer"><p className="muted-text">Quản lý thiết bị và lịch bảo trì</p></div>
    </aside>
    <main className="main-panel"><header className="topbar"><div><p className="eyebrow">Hệ thống</p><h1>{title}</h1></div></header>
      <div className="content-area"><Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/assets" element={<AssetsPage />} />
        <Route path="/assets/:id/qr/print" element={<QrPrintPage />} />
        <Route path="/scan" element={<ScannerPage />} />
        <Route path="/maintenance" element={<MaintenancePage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="*" element={<div className="panel"><h2>Không tìm thấy trang</h2><NavLink to="/">Về tổng quan</NavLink></div>} />
      </Routes></div>
    </main>
  </div>;
}
export default function App() { return <BrowserRouter><Layout /></BrowserRouter>; }
