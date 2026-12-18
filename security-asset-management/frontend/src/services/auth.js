const STORAGE_KEY = 'security_asset_auth';

export const ROLE_LABELS = {
  admin: 'Quản trị viên',
  technician: 'Kỹ thuật viên',
  staff: 'Nhân viên',
};

export function getAuth() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || !parsed?.user) return null;
    if (parsed.expires_at && Date.now() >= Date.parse(parsed.expires_at)) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getToken() {
  return getAuth()?.token || '';
}

export function getUser() {
  return getAuth()?.user || null;
}

export function setAuth(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  window.dispatchEvent(new Event('security-asset:auth-changed'));
}

export function clearAuth() {
  localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event('security-asset:auth-changed'));
}

export function hasRole(...roles) {
  const role = getUser()?.role;
  return Boolean(role && roles.includes(role));
}

export function roleLabel(role) {
  return ROLE_LABELS[role] || role || '';
}
