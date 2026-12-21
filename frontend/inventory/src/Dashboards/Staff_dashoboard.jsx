import { cloneElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { changeTheme } from '../Components/Theme';
import Accounts from '../Users/Accounts';
import logo from '../assets/ume_logo.png';
import Add_category from '../stocks/Add_category';
import Add_stationary from '../stocks/Add_Stationary';
import { API_BASE_URL } from '../config/api';
import Add_department from '../Users/Add_department';
import Stationery_withdrawal from '../stocks/Stationery_withdrawal';
import Menu_controller from './Menu_controller';
import Add_classroom from '../Classroom/Add_classroom';
import Graph from '../Components/Graph';
import Classroom_items from '../Classroom/Classroom_items';
import Restock_stationary from '../stocks/Restock_Stationary';
import Notification from '../Components/Notification';
import Delete_history from '../Components/Delete_history';
import { LanguageToggle } from '../i18n/LanguageContext';
import Request_item from '../stocks/Request_item';
import Approve_request from '../stocks/Approve_request';

const IMG_BASE = API_BASE_URL;

const BASE_URL = `${API_BASE_URL}/api/accounts`;
const AUTH_URL = `${API_BASE_URL}/api/auth`;

const handle = async (res) => {
  let data;
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok || data.success === false) {
    throw new Error(data.message || data.error || `Request failed (${res.status})`);
  }
  return data;
};

const getToken = () => localStorage.getItem('token') || '';

const api = {
  list: ({ page = 1, limit = 10, search = '' } = {}) => {
    const qs = new URLSearchParams({ page, limit, search }).toString();
    return fetch(`${BASE_URL}?${qs}`).then(handle);
  },
  getOne: (id) => fetch(`${BASE_URL}/${id}`).then(handle),
  getQr: (id) => fetch(`${BASE_URL}/${id}/qr`).then(handle),
  create: (fd) => fetch(BASE_URL, { method: 'POST', body: fd }).then(handle),
  update: (id, fd) => fetch(`${BASE_URL}/${id}`, { method: 'PUT', body: fd }).then(handle),
  remove: (id) => fetch(`${BASE_URL}/${id}`, { method: 'DELETE' }).then(handle),
  toggle: (id) => fetch(`${BASE_URL}/${id}/toggle`, { method: 'PATCH' }).then(handle),
  regenerateQr: (id) =>
    fetch(`${BASE_URL}/${id}/regenerate-qr`, { method: 'POST' }).then(handle),
  qrLogin: (token) =>
    fetch(`${BASE_URL}/qr-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    }).then(handle),

  changePassword: (current_password, new_password) =>
    fetch(`${AUTH_URL}/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getToken()}`,
      },
      body: JSON.stringify({ current_password, new_password }),
    }).then(handle),

  me: () =>
    fetch(`${AUTH_URL}/me`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    }).then(handle),

  updateProfileImage: (file) => {
    const fd = new FormData();
    fd.append('profile_image', file);
    return fetch(`${AUTH_URL}/profile-image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${getToken()}` },
      body: fd,
    }).then(handle);
  },
};

// ---- GROUPED MENU CONFIG ----
const MENU_CONFIG = [
  {
    key: 'graph',
    label: 'Dashboard',
    icon: 'fa-solid fa-gauge',
    element: <Graph />,
  },
  {
    key: 'request',
    label: 'Request',
    icon: 'fa-solid fa-paper-plane',
    children: [
      { key: 'request', label: 'Request Item', icon: 'fa-solid fa-list', element: <Request_item /> },
      { key: 'approve', label: 'Approve', icon: 'fa-solid fa-list', element: <Approve_request /> },
    ],
  },
  {
    key: 'stationary',
    label: 'Stationaries',
    icon: 'fa-solid fa-boxes-stacked',
    children: [
      { key: 'categories', label: 'Category', icon: 'fa-solid fa-list', element: <Add_category /> },
      { key: 'stationary', label: 'Add Items', icon: 'fa-solid fa-box', element: <Add_stationary /> },
      { key: 'withdraw', label: 'Withdraw Items', icon: 'fa-solid fa-list', element: <Stationery_withdrawal /> },
      { key: 'restock_item', label: 'Restock Item', icon: 'fa-solid fa-boxes-stacked', element: <Restock_stationary /> },
    ],
  },
  {
    key: 'Classroom',
    label: 'Classrooms',
    icon: 'fa-solid fa-school',
    children: [
      { key: 'classroom', label: 'Add Classroom', icon: 'fa-solid fa-list', element: <Add_classroom /> },
      { key: 'classroom_item', label: 'Add item in room', icon: 'fa-solid fa-box', element: <Classroom_items /> },
    ],
  },
  {
    key: 'users',
    label: 'Users',
    icon: 'fa-solid fa-users',
    children: [
      { key: 'accounts', label: 'Account', icon: 'fa-solid fa-user', element: <Accounts /> },
      { key: 'departments', label: 'Department', icon: 'fa-solid fa-building', element: <Add_department /> },
      { key: 'delete_history', label: 'Deletion History', icon: 'fa-solid fa-clock-rotate-left', element: <Delete_history /> },
    ],
  },
  {
    key: 'Menu',
    label: 'Menu Controller',
    icon: 'fa-solid fa-bars',
    children: [
      { key: 'Menu', label: 'Menu Check', icon: 'fa-solid fa-check', element: <Menu_controller /> },
    ],
  },
];

// Flatten for active lookup
const FLAT_MENU = MENU_CONFIG.flatMap((g) => (g.children ? g.children : [g]));

export default function Staff_dashboard() {
  const navigate = useNavigate();
  const { user, logout, refreshUser } = useAuth();

  const [open, setOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeKey, setActiveKey] = useState(MENU_CONFIG[0]?.key ?? null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [menuUserOpen, setMenuUserOpen] = useState(false);
  const [liveUser, setLiveUser] = useState(user || null);
  const [toast, setToast] = useState(null);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [permissionKeys, setPermissionKeys] = useState([]);
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);
  const [restockTargetId, setRestockTargetId] = useState(null);
  const [requestTargetId, setRequestTargetId] = useState(null);
  const [requestTargetNonce, setRequestTargetNonce] = useState(0);
  const [stockAlertCount, setStockAlertCount] = useState(0);
  const [requestUnreadByType, setRequestUnreadByType] = useState({
    new_request: 0,
    approved: 0,
    rejected: 0,
  });
  const handleRequestUnreadCountChange = useCallback(
    (counts) => setRequestUnreadByType(counts),
    []
  );

  const role = String(liveUser?.role || '').toLowerCase();
  const canViewStockNotifications = role === 'admin'
    || (permissionsLoaded && permissionKeys.includes('notification'));
  const canRestock = role === 'admin'
    || (permissionsLoaded && permissionKeys.includes('restock_stationary'));

  const visibleMenuConfig = useMemo(() => {
    if (role === 'admin') {
      return MENU_CONFIG;
    }

    return MENU_CONFIG
      .map((group) => {
        if (String(group.key).toLowerCase() === 'menu') return null;
        if (!group.children) {
          return permissionKeys.includes(group.key) ? group : null;
        }
        const children = group.children.filter((child) => permissionKeys.includes(child.key));
        return children.length ? { ...group, children } : null;
      })
      .filter(Boolean);
  }, [role, permissionKeys]);

  const flatMenu = useMemo(
    () => visibleMenuConfig.flatMap((group) => (group.children ? group.children : [group])),
    [visibleMenuConfig]
  );

  // track which groups are expanded (default: all open)
  const [openGroups, setOpenGroups] = useState(() =>
    Object.fromEntries(
      visibleMenuConfig.filter((g) => g.children).map((g) => [g.key, true])
    )
  );

  const userMenuRef = useRef(null);

  useEffect(() => { setLiveUser(user || null); }, [user]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/menu-permissions/me`, {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        const data = await response.json().catch(() => ({}));
        if (!cancelled) {
          setPermissionKeys(data.is_admin
            ? ['graph','request', 'approve', 'categories', 'stationary', 'withdraw', 'restock_item', 'accounts', 'departments', 'Menu', 'Classroom', 'classroom_item', 'notification']
            : (data.menu_keys || []));
        }
      } catch {
        if (!cancelled) setPermissionKeys([]);
      } finally {
        if (!cancelled) setPermissionsLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const loadStockAlertCount = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/restock?scope=low&limit=1`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      const data = await handle(response);
      setStockAlertCount(Number(data.summary?.alert) || 0);
    } catch (error) {
      console.error('[dashboard/stock-alert-count]', error);
    }
  }, []);

  const canLoadStockAlerts = role === 'admin'
    || (permissionsLoaded && (permissionKeys.includes('notification') || canRestock));

  useEffect(() => {
    if (!canLoadStockAlerts) {
      setStockAlertCount(0);
      return undefined;
    }
    loadStockAlertCount();
    const timer = setInterval(loadStockAlertCount, 30000);
    window.addEventListener('stock-alerts-updated', loadStockAlertCount);
    return () => {
      clearInterval(timer);
      window.removeEventListener('stock-alerts-updated', loadStockAlertCount);
    };
  }, [canLoadStockAlerts, loadStockAlertCount]);

  useEffect(() => {
    if (!permissionsLoaded) return;
    if (flatMenu.length === 0) {
      setActiveKey(null);
      return;
    }
    if (!flatMenu.some((item) => item.key === activeKey)) {
      setActiveKey(flatMenu[0].key);
    }
  }, [permissionsLoaded, flatMenu, activeKey]);

  useEffect(() => {
    const onDoc = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setMenuUserOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await api.me();
        if (!cancelled && r?.user) setLiveUser(r.user);
      } catch { /* ignore */ }
      try { await refreshUser?.(); } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line
  }, []);

  const active = useMemo(
    () => flatMenu.find((m) => m.key === activeKey),
    [activeKey, flatMenu]
  );

  // filter menu items by sidebar search (groups stay grouped)
  const filteredMenu = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    if (!q) return visibleMenuConfig;
    return visibleMenuConfig
      .map((g) => {
        if (!g.children) {
          return g.label.toLowerCase().includes(q) ? g : null;
        }
        const matchedChildren = g.children.filter((c) =>
          c.label.toLowerCase().includes(q)
        );
        const groupMatches = g.label.toLowerCase().includes(q);
        if (groupMatches) return g;
        if (matchedChildren.length) return { ...g, children: matchedChildren };
        return null;
      })
      .filter(Boolean);
  }, [sidebarSearch, visibleMenuConfig]);

  const toggleGroup = (key) =>
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  const askLogout = () => {
    setMenuUserOpen(false);
    setLogoutOpen(true);
  };

  const confirmLogout = () => {
    setLogoutOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  const handleMenuClick = (item) => {
    if (item.path) { navigate(item.path); return; }
    setRestockTargetId(null);
    setRequestTargetId(null);
    setActiveKey(item.key);
    setMobileOpen(false);
  };

  const handleNavigateToRestock = (itemId) => {
    if (!canRestock) return;
    setRestockTargetId(itemId);
    setRequestTargetId(null);
    setActiveKey('restock_stationary');
    setMobileOpen(false);
  };

  const handleNavigateToRequest = (notification) => {
    const targetKey = notification.type === 'new_request' ? 'approve' : 'request';
    if (!flatMenu.some((item) => item.key === targetKey)) return;
    setRestockTargetId(null);
    setRequestTargetId(notification.request_id);
    setRequestTargetNonce((nonce) => nonce + 1);
    setActiveKey(targetKey);
    setMobileOpen(false);
  };

  const initials = (name) =>
    (name || liveUser?.username || '?').trim().charAt(0).toUpperCase();

  const avatar = liveUser?.profile_image
    ? `${IMG_BASE}${liveUser.profile_image}`
    : null;

  const activeElement = active?.element
    ? cloneElement(active.element, active.key === 'restock_stationary'
      ? { initialItemId: restockTargetId }
      : ['approve', 'request'].includes(active.key)
        ? { initialRequestId: requestTargetId, initialRequestNonce: requestTargetNonce }
        : {})
    : null;

  return (
    <div className="h-screen overflow-hidden bg-[var(--background-color)] text-[var(--text-color)] flex">
      {/* SIDEBAR (desktop) */}
      <aside
        className={`hidden md:flex flex-col shrink-0 h-full overflow-hidden border-r border-black/5
                    bg-gradient-to-b from-[var(--second-background-color)] to-[var(--background-color)]
                    transition-[width] duration-300 ease-out
                    ${open ? 'w-60' : 'w-[70px] pl-1 pr-1'}`}
      >
        {/* Brand */}
        <div className={`flex items-center h-16 shrink-0 ${open ? 'gap-3 px-4' : 'justify-center px-0'}`}>
          <div className="w-9 h-9 rounded-full bg-[var(--background-color)] shadow flex items-center justify-center shrink-0">
            <img src={logo} alt="" />
          </div>
          {open && <span className="font-bold tracking-tight truncate">UME - Inventory</span>}
        </div>

        {/* Search — only when expanded */}
        {open && (
          <div className="px-2 pb-2 shrink-0">
            <div className="relative">
              <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-xs " />
              <input
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Search menu…"
                className="w-full rounded-xl bg-[var(--background-color)] pl-9 pr-8 py-2 text-sm outline-none
                           transition focus:ring-2 focus:ring-[var(--second-background-color)]
                           placeholder:opacity-60"
              />
              {sidebarSearch && (
                <button
                  onClick={() => setSidebarSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md
                             flex items-center justify-center opacity-60 hover:opacity-100 transition"
                  title="Clear search"
                >
                  <i className="fa-solid fa-xmark text-xs" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Menu */}
        <nav className={`flex-1 overflow-y-auto overflow-x-hidden hide-scrollbar py-2 space-y-1 ${open ? 'px-2' : 'px-0'}`}>
          {filteredMenu.length === 0 ? (
            open && (
              <p className="text-xs text-center py-4 px-2">
                No menu matches "{sidebarSearch}"
              </p>
            )
          ) : (
            filteredMenu.map((item) =>
              item.children ? (
                <SidebarGroup
                  key={item.key}
                  group={item}
                  open={open}
                  isOpen={!!openGroups[item.key]}
                  onToggle={() => toggleGroup(item.key)}
                  activeKey={activeKey}
                  stockAlertCount={stockAlertCount}
                  requestUnreadByType={requestUnreadByType}
                  onItemClick={(child) => handleMenuClick(child)}
                />
              ) : (
                <SidebarItem
                  key={item.key}
                  item={item}
                  open={open}
                  active={item.key === activeKey}
                  onClick={() => handleMenuClick(item)}
                />
              )
            )
          )}
        </nav>

        {/* Collapse toggle */}
        <button
          onClick={() => setOpen((v) => !v)}
          title={open ? 'Collapse' : 'Expand'}
          className={`m-2 h-10 rounded-xl flex items-center justify-center gap-2
                     bg-[var(--second-background-color)] hover:scale-[1.02] active:scale-95
                     transition cursor-pointer text-sm font-medium
                     ${open ? 'px-3' : 'px-0'}`}
        >
          <i className={`fa-solid ${open ? 'fa-angles-left' : 'fa-angles-right'}`} />
          {open && <span>Collapse</span>}
        </button>
      </aside>

      {/* MOBILE DRAWER */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-40">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-[fadeIn_200ms_ease-out]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 w-72 h-full bg-[var(--second-background-color)] flex flex-col shadow-2xl
                            animate-[slideInLeft_280ms_cubic-bezier(0.34,1.56,0.64,1)]">
            <div className="flex items-center justify-between px-4 h-16 shrink-0">
              <div className="flex items-center gap-2">
                <span className="font-bold">UME</span>
                <LanguageToggle className="bg-[var(--background-color)]" />
              </div>
              <button
                onClick={() => setMobileOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            {/* Search — mobile */}
            <div className="px-2 pb-2 shrink-0 mt-5">
              <div className="relative">
                <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-xs" />
                <input
                  value={sidebarSearch}
                  onChange={(e) => setSidebarSearch(e.target.value)}
                  placeholder="Search menu…"
                  className="w-full rounded-xl bg-[var(--background-color)] pl-9 pr-8 py-2 text-sm outline-none
                             transition focus:ring-2 focus:ring-[var(--second-background-color)]
                             placeholder:opacity-60"
                />
                {sidebarSearch && (
                  <button
                    onClick={() => setSidebarSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md
                               flex items-center justify-center  hover:opacity-100 transition"
                  >
                    <i className="fa-solid fa-xmark text-xs" />
                  </button>
                )}
              </div>
            </div>

            <nav className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
              {filteredMenu.length === 0 ? (
                <p className="text-xs text-center py-4 px-2">
                  No menu matches "{sidebarSearch}"
                </p>
              ) : (
                filteredMenu.map((item) =>
                  item.children ? (
                    <SidebarGroup
                      key={item.key}
                      group={item}
                      open
                      isOpen={!!openGroups[item.key]}
                      onToggle={() => toggleGroup(item.key)}
                      activeKey={activeKey}
                      stockAlertCount={stockAlertCount}
                      requestUnreadByType={requestUnreadByType}
                      onItemClick={(child) => handleMenuClick(child)}
                    />
                  ) : (
                    <SidebarItem
                      key={item.key}
                      item={item}
                      open
                      active={item.key === activeKey}
                      onClick={() => handleMenuClick(item)}
                    />
                  )
                )
              )}
            </nav>
          </aside>
        </div>
      )}

      {/* MAIN */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        <header className="h-16 shrink-0 flex items-center justify-between gap-3 px-3 sm:px-5
                           border-b border-[var(--text-color)] bg-[var(--background-color)]/70 backdrop-blur z-50">
          <div className="flex items-center gap-2">
            <button
              className="md:hidden w-10 h-10 rounded-xl bg-[var(--second-background-color)] flex items-center justify-center"
              onClick={() => setMobileOpen(true)}
            >
              <i className="fa-solid fa-bars" />
            </button>
            <h1 className="text-base sm:text-lg truncate">
              {active?.label ?? 'Dashboard'}
            </h1>
          </div>

          <div className="flex items-center gap-2 relative" ref={userMenuRef}>
            <Notification
              onNavigateToRestock={canRestock ? handleNavigateToRestock : undefined}
              onNavigateToRequest={handleNavigateToRequest}
              onUnreadCountChange={handleRequestUnreadCountChange}
              canNavigateToRestock={canRestock}
              showStockAlerts={canViewStockNotifications}
            />
            <LanguageToggle className="hidden sm:inline-flex bg-[var(--second-background-color)]" />
            <button
              onClick={() => setMenuUserOpen((v) => !v)}
              className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-xl hover:bg-[var(--second-background-color)] transition cursor-pointer"
            >
              {avatar ? (
                <img
                  src={avatar}
                  alt="avatar"
                  className="w-9 h-9 rounded-full object-cover border border-white shadow"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-[var(--second-background-color)] shadow flex items-center justify-center font-bold">
                  {initials(liveUser?.fullname)}
                </div>
              )}
              <div className="hidden sm:block text-left leading-tight">
                <p className="text-sm truncate max-w-[160px]">
                  {liveUser?.fullname || liveUser?.username || 'User'}
                </p>
                <p className="text-[11px] opacity-70 capitalize truncate">
                  {liveUser?.role || 'member'}
                </p>
              </div>
              <i
                className={`fa-solid fa-chevron-down text-xs opacity-60 transition-transform ${menuUserOpen ? 'rotate-180' : ''
                  }`}
              />
            </button>

            {menuUserOpen && (
              <div className="absolute right-0 top-14 w-56 rounded-2xl shadow-2xl overflow-hidden
                              bg-[var(--second-background-color)] border border-black/5
                              animate-[popIn_200ms_ease-out] z-50">
                <div className="px-4 py-3 border-b border-black/5">
                  <p className="text-sm truncate">
                    {liveUser?.fullname || liveUser?.username}
                  </p>
                  <p className="text-xs opacity-70 truncate">{liveUser?.email}</p>
                </div>
                <button
                  onClick={() => { setMenuUserOpen(false); setProfileOpen(true); }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-[var(--background-color)] transition text-left cursor-pointer"
                >
                  <i className="fa-solid fa-user w-4" />
                  My Profile
                </button>
                <button
                  onClick={changeTheme}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-[var(--background-color)] transition text-left cursor-pointer"
                >
                  <i className="fa-solid fa-moon w-4" />
                  Change Theme
                </button>
                <button
                  onClick={askLogout}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm  hover:bg-red-500 hover:text-white transition text-left cursor-pointer"
                >
                  <i className="fa-solid fa-right-from-bracket w-4" />
                  Logout
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
          {activeElement ? (
            activeElement
          ) : active ? (
            <Placeholder name={active.label} />
          ) : (
            <></>
          )}
        </main>
      </div>

      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        user={liveUser}
        onChanged={async () => {
          try {
            const r = await api.me();
            if (r?.user) setLiveUser(r.user);
            await refreshUser?.();
          } catch { /* ignore */ }
        }}
        onNotify={(t) => setToast(t)}
      />

      <PopupModal
        open={!!toast}
        onClose={() => setToast(null)}
        type={toast?.type || 'success'}
        title={toast?.title || ''}
        message={toast?.message || ''}
      />

      <LogoutModal
        open={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        onConfirm={confirmLogout}
        name={liveUser?.fullname || liveUser?.username || 'User'}
      />

      <style>{`
        @keyframes popIn {
          0% { transform: scale(.9); opacity: 0; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes slideInLeft { from { transform: translateX(-100%); } to { transform: translateX(0); } }
        @keyframes popupBackdrop {
          from { opacity: 0; backdrop-filter: blur(0px); }
          to { opacity: 1; backdrop-filter: blur(6px); }
        }
        @keyframes popupCard {
          0% { transform: scale(.7) translateY(20px); opacity: 0; }
          60% { transform: scale(1.04) translateY(0); opacity: 1; }
          100% { transform: scale(1) translateY(0); opacity: 1; }
        }
        @keyframes checkPop {
          0% { transform: scale(0) rotate(-45deg); opacity: 0; }
          60% { transform: scale(1.25) rotate(0deg); opacity: 1; }
          100% { transform: scale(1) rotate(0deg); opacity: 1; }
        }
        @keyframes drawCheck { to { stroke-dashoffset: 0; } }
        @keyframes shakeX {
          10%, 90% { transform: translateX(-2px); }
          20%, 80% { transform: translateX(4px); }
          30%, 50%, 70% { transform: translateX(-6px); }
          40%, 60% { transform: translateX(6px); }
        }
        @keyframes pulseRing {
          0% { transform: scale(.85); opacity: .8; }
          80%, 100% { transform: scale(1.6); opacity: 0; }
        }
        @keyframes logoutArrow {
          0% { transform: translateX(0); opacity: 1; }
          50% { transform: translateX(4px); opacity: 1; }
          100% { transform: translateX(0); opacity: 1; }
        }
      `}</style>
    </div>
  );
}

/* Sidebar item — icon-only centered when collapsed */
function SidebarItem({ item, open, active, onClick }) {
  return (
    <button
      onClick={onClick}
      title={!open ? item.label : undefined}
      className={`group w-full flex items-center rounded-xl text-sm font-medium cursor-pointer
                  transition relative
                  ${open
          ? 'gap-3 px-3 py-2.5'
          : 'justify-center px-0 py-3'}
                  ${active
          ? 'bg-[var(--background-color)] shadow'
          : 'hover:bg-[var(--background-color)]/70'
        }`}
    >
      <i className={`${item.icon || 'fa-solid fa-circle'} w-5 text-center shrink-0`} />
      {open && <span className="truncate">{item.label}</span>}
    </button>
  );
}

/* Sidebar group with collapsible children */
function SidebarGroup({
  group,
  open,
  isOpen,
  onToggle,
  activeKey,
  stockAlertCount = 0,
  requestUnreadByType = {},
  onItemClick,
}) {
  const hasActiveChild = group.children?.some((c) => c.key === activeKey);
  const hasRestockChild = group.children?.some((child) =>
    ['restock_stationary', 'restock_item'].includes(child.key)
  );
  const hasRequestChild = group.children?.some((child) => ['request', 'approve'].includes(child.key));
  const requestGroupUnreadCount = (Number(requestUnreadByType.new_request) || 0)
    + (Number(requestUnreadByType.approved) || 0)
    + (Number(requestUnreadByType.rejected) || 0);
  const collapsedBadgeCount = hasRestockChild ? stockAlertCount : hasRequestChild ? requestGroupUnreadCount : 0;

  // When collapsed (icon-only), just show the group icon centered
  if (!open) {
    return (
      <button
        onClick={onToggle}
        title={collapsedBadgeCount > 0 ? `${group.label} (${collapsedBadgeCount})` : group.label}
        className="group w-full flex items-center justify-center rounded-xl py-3 cursor-pointer
                   transition relative hover:bg-[var(--background-color)]/70"
      >
        <i className={`${group.icon || 'fa-solid fa-folder'} w-5 text-center shrink-0`} />
        {collapsedBadgeCount > 0 && (
          <span className="absolute right-1 top-0 flex h-[18px] min-w-[18px] items-center justify-center
                           rounded-full bg-red-500 px-1 text-[10px] font-bold text-white shadow-md">
            {collapsedBadgeCount > 99 ? '99+' : collapsedBadgeCount}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="space-y-1">
      {/* Group header */}
      <button
        onClick={onToggle}
        className={`group w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium
                    cursor-pointer transition relative
                    ${hasActiveChild
            ? 'bg-[var(--background-color)]/60'
            : 'hover:bg-[var(--background-color)]/70'}`}
      >
        <i className={`${group.icon || 'fa-solid fa-folder'} w-5 text-center shrink-0`} />
        <span className="truncate flex-1 text-left">{group.label}</span>
        {hasRestockChild && stockAlertCount > 0 && (
          <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full
                           bg-red-500 px-1 text-[10px] font-bold text-white shadow-md">
            {stockAlertCount > 99 ? '99+' : stockAlertCount}
          </span>
        )}
        {hasRequestChild && requestGroupUnreadCount > 0 && (
          <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full
                           bg-red-500 px-1 text-[10px] font-bold text-white shadow-md">
            {requestGroupUnreadCount > 99 ? '99+' : requestGroupUnreadCount}
          </span>
        )}
        <i
          className={`fa-solid fa-chevron-down text-[10px] opacity-60 transition-transform duration-200
                      ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Children */}
      {isOpen && (
        <div className="ml-3 pl-3 border-l border-[var(--text-color)]/15 space-y-1
                        animate-[fadeIn_200ms_ease-out]">
          {group.children.map((child) => {
            const isActive = child.key === activeKey;
            const childAlertCount = ['restock_stationary', 'restock_item'].includes(child.key)
              ? stockAlertCount
              : child.key === 'approve'
                ? Number(requestUnreadByType.new_request) || 0
                : child.key === 'request'
                  ? (Number(requestUnreadByType.approved) || 0) + (Number(requestUnreadByType.rejected) || 0)
                  : 0;
            return (
              <button
                key={child.key}
                onClick={() => onItemClick(child)}
                className={`group w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm
                            cursor-pointer transition relative
                            ${isActive
                    ? 'bg-[var(--background-color)] shadow font-medium'
                    : 'hover:bg-[var(--background-color)]/70'}`}
              >
                <i className={`${child.icon || 'fa-solid fa-circle'} w-4 text-center shrink-0 text-xs opacity-80`} />
                <span className="truncate">{child.label}</span>
                {childAlertCount > 0 && (
                  <span className="ml-auto flex h-[18px] min-w-[18px] items-center justify-center rounded-full
                                   bg-red-500 px-1 text-[10px] font-bold text-white shadow-md">
                    {childAlertCount > 99 ? '99+' : childAlertCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* Profile Modal */
function ProfileModal({ open, onClose, user, onChanged, onNotify }) {
  const [tab, setTab] = useState('info');
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [showPw, setShowPw] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [qr, setQr] = useState({ loading: false, img: null, name: '' });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [photoSaving, setPhotoSaving] = useState(false);
  const photoInputRef = useRef(null);

  useEffect(() => {
    if (!open) {
      setTab('info');
      setMsg({ type: '', text: '' });
      setPwForm({ current: '', next: '', confirm: '' });
      setQr({ loading: false, img: null, name: '' });
      setSaving(false);
      setPhotoFile(null);
      setPhotoPreview(null);
      setPhotoSaving(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open || tab !== 'qr' || !user?.id) return;
    if (qr.img) return;
    (async () => {
      try {
        setQr((q) => ({ ...q, loading: true }));
        const r = await api.getQr(user.id);
        setQr({ loading: false, img: r.qr_code, name: r.username || user.username });
      } catch (e) {
        setQr({ loading: false, img: null, name: '' });
        setMsg({ type: 'error', text: e.message || 'Failed to load QR.' });
      }
    })();
    // eslint-disable-next-line
  }, [open, tab, user?.id]);

  const submitPassword = async (e) => {
    e.preventDefault();
    setMsg({ type: '', text: '' });

    if (!pwForm.current) return setMsg({ type: 'error', text: 'Enter current password.' });
    if (pwForm.next.length < 6)
      return setMsg({ type: 'error', text: 'New password must be at least 6 characters.' });
    if (pwForm.next !== pwForm.confirm)
      return setMsg({ type: 'error', text: 'Passwords do not match.' });

    setSaving(true);
    try {
      await api.changePassword(pwForm.current, pwForm.next);
      setPwForm({ current: '', next: '', confirm: '' });
      await onChanged?.();
      onClose?.();
      onNotify?.({
        type: 'success',
        title: 'Password Updated',
        message: 'Your password has been changed successfully. Use the new password next time you sign in.',
      });
    } catch (err) {
      const text = err.message || 'Failed to update password.';
      setMsg({ type: 'error', text });
      onNotify?.({
        type: 'error',
        title: 'Update Failed',
        message: text,
      });
    } finally {
      setSaving(false);
    }
  };

  const downloadQr = () => {
    if (!qr.img) return;
    const a = document.createElement('a');
    a.href = qr.img;
    a.download = `qr_${qr.name || user?.username || 'account'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const selectProfileImage = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type)) {
      const text = 'Please select a JPG, PNG, GIF, or WEBP image.';
      setMsg({ type: 'error', text });
      onNotify?.({ type: 'error', title: 'Invalid Image', message: text });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      const text = 'Profile image must be 5 MB or smaller.';
      setMsg({ type: 'error', text });
      onNotify?.({ type: 'error', title: 'Image Too Large', message: text });
      return;
    }

    setMsg({ type: '', text: '' });
    setPhotoFile(file);
    setPhotoPreview((preview) => {
      if (preview) URL.revokeObjectURL(preview);
      return URL.createObjectURL(file);
    });
  };

  const uploadProfileImage = async () => {
    if (!photoFile) return;
    setPhotoSaving(true);
    setMsg({ type: '', text: '' });
    try {
      await api.updateProfileImage(photoFile);
      await onChanged?.();
      setPhotoFile(null);
      setPhotoPreview((preview) => {
        if (preview) URL.revokeObjectURL(preview);
        return null;
      });
      onNotify?.({
        type: 'success',
        title: 'Profile Updated',
        message: 'Your profile image has been changed successfully.',
      });
    } catch (err) {
      const text = err.message || 'Failed to update profile image.';
      setMsg({ type: 'error', text });
      onNotify?.({ type: 'error', title: 'Update Failed', message: text });
    } finally {
      setPhotoSaving(false);
    }
  };

  if (!open) return null;

  const avatar = user?.profile_image ? `${IMG_BASE}${user.profile_image}` : null;
  const displayedAvatar = photoPreview || avatar;
  const fmtDate = (v) =>
    v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-[fadeIn_200ms_ease-out]"
        onClick={onClose}
      />
      <div className="relative w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden
                      bg-[var(--background-color)] animate-[popupCard_300ms_cubic-bezier(0.34,1.56,0.64,1)]">
        <div className="relative px-6 pt-6 pb-5 bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)]">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[var(--second-background-color)] cursor-pointer transition"
          >
            <i className="fa-solid fa-xmark" />
          </button>
          <div className="flex items-center gap-4">
            {displayedAvatar ? (
              <div className="relative">
                <img src={displayedAvatar} alt="Profile" className="w-16 h-16 rounded-full object-cover shadow-lg" />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[var(--background-color)] border border-black/10
                             shadow flex items-center justify-center hover:scale-105 active:scale-95 transition"
                  title="Change profile image"
                  aria-label="Change profile image"
                >
                  <i className="fa-solid fa-camera text-xs" />
                </button>
              </div>
            ) : (
              <div className="relative">
                <div className="w-16 h-16 rounded-full bg-[var(--second-background-color)] flex items-center justify-center text-2xl font-bold shadow">
                  {(user?.fullname || user?.username || '?').charAt(0).toUpperCase()}
                </div>
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[var(--background-color)] border border-black/10
                             shadow flex items-center justify-center hover:scale-105 active:scale-95 transition"
                  title="Upload profile image"
                  aria-label="Upload profile image"
                >
                  <i className="fa-solid fa-camera text-xs" />
                </button>
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-lg font-bold truncate">
                {user?.fullname || user?.username}
              </h2>
              <p className="text-sm truncate">{user?.email}</p>
              <span className="inline-block mt-1 text-[11px] px-2 py-0.5 rounded-full capitalize bg-[var(--background-color)] border border-black/5">
                {user?.role || '__'}
              </span>
            </div>

            {photoFile && (
              <button
                type="button"
                onClick={uploadProfileImage}
                disabled={photoSaving}
                className="px-3 py-2 rounded-xl text-xs font-medium bg-[var(--background-color)] shadow cursor-pointer
                           hover:scale-[1.03] active:scale-95 transition disabled:opacity-60"
              >
                {photoSaving ? <i className="fa-solid fa-spinner fa-spin mr-2" /> : <i className="fa-solid fa-check mr-2" />}
                Save Photo
              </button>
            )}

            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              className="hidden"
              onChange={selectProfileImage}
            />
          </div>
        </div>

        <div className="flex gap-1 px-3 pt-3">
          {[
            { k: 'info', label: 'Details', icon: 'fa-solid fa-id-card' },
            { k: 'password', label: 'Change Password', icon: 'fa-solid fa-key' },
            { k: 'qr', label: 'QR Code', icon: 'fa-solid fa-qrcode' },
          ].map((t) => (
            <button
              key={t.k}
              onClick={() => { setTab(t.k); setMsg({ type: '', text: '' }); }}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium transition-all duration-200
                ${tab === t.k
                  ? 'bg-[var(--second-background-color)] shadow scale-105'
                  : 'hover:bg-[var(--second-background-color)]/60'}`}
            >
              <i className={t.icon} />
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          ))}
        </div>

        <div className="p-5 sm:p-6">
          {tab === 'info' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm animate-[popIn_220ms_ease-out]">
              <div>
                <p className="text-xs mb-1">Username:</p>
                <p className="font-medium">{user?.username || '—'}</p>
              </div>
              <div>
                <p className="text-xs mb-1">Email:</p>
                <p className="font-medium">{user?.email || '—'}</p>
              </div>
              <div>
                <p className="text-xs mb-1">Phone:</p>
                <p className="font-medium">{user?.phone_number || '—'}</p>
              </div>
              <div>
                <p className="text-xs mb-1">Role:</p>
                <p className="font-medium">{user?.role || '—'}</p>
              </div>
              <div>
                <p className="text-xs mb-1">Department:</p>
                <p className="font-medium">{user?.department || '—'}</p>
              </div>
              <div>
                <p className="text-xs mb-1">Position:</p>
                <p className="font-medium">{user?.position || '—'}</p>
              </div>
              <div>
                <p className="text-xs mb-1">Date of Birth:</p>
                <p className="font-medium">{fmtDate(user?.date_of_birth)}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs mb-1">Address:</p>
                <p className="font-medium">{user?.address || '—'}</p>
              </div>
            </div>
          )}

          {tab === 'password' && (
            <form onSubmit={submitPassword} className="space-y-3 max-w-md animate-[popIn_220ms_ease-out]">
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-lg
                   bg-[var(--second-background-color)] hover:scale-[1.03] active:scale-95 transition"
                >
                  <i className={`fa-solid ${showPw ? 'fa-eye-slash' : 'fa-eye'}`} />
                  {showPw ? 'Hide all' : 'Show all'}
                </button>
              </div>

              <div className="relative">
                <label className="block text-sm font-medium mb-1">Current Password</label>
                <input
                  type={showPw ? 'text' : 'password'}
                  value={pwForm.current}
                  onChange={(e) => setPwForm({ ...pwForm, current: e.target.value })}
                  className="w-full rounded-xl bg-[var(--second-background-color)] px-4 py-2.5 pr-11 text-sm outline-none
                   transition focus:ring-2 focus:ring-[var(--second-background-color)]"
                  autoComplete="current-password"
                />
              </div>

              <div className="relative">
                <label className="block text-sm font-medium mb-1">New Password</label>
                <input
                  type={showPw ? 'text' : 'password'}
                  value={pwForm.next}
                  onChange={(e) => setPwForm({ ...pwForm, next: e.target.value })}
                  className="w-full rounded-xl bg-[var(--second-background-color)] px-4 py-2.5 pr-11 text-sm outline-none
                   transition focus:ring-2 focus:ring-[var(--second-background-color)]"
                  autoComplete="new-password"
                />
              </div>

              <div className="relative">
                <label className="block text-sm font-medium mb-1">Confirm New Password</label>
                <input
                  type={showPw ? 'text' : 'password'}
                  value={pwForm.confirm}
                  onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })}
                  className="w-full rounded-xl bg-[var(--second-background-color)] px-4 py-2.5 pr-11 text-sm outline-none
                   transition focus:ring-2 focus:ring-[var(--second-background-color)]"
                  autoComplete="new-password"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-[var(--second-background-color)] font-medium
                 shadow transition hover:scale-[1.02] active:scale-95 disabled:opacity-60"
              >
                {saving ? <i className="fa-solid fa-spinner fa-spin mr-2" /> : null}
                Confirm
              </button>
            </form>
          )}

          {tab === 'qr' && (
            <div className="flex flex-col items-center animate-[popIn_220ms_ease-out]">
              {qr.loading ? (
                <div className="w-56 h-56 rounded-2xl bg-[var(--second-background-color)] flex items-center justify-center">
                  <i className="fa-solid fa-spinner fa-spin text-2xl" />
                </div>
              ) : qr.img ? (
                <img
                  src={qr.img}
                  alt="QR"
                  className="w-56 h-56 rounded-2xl bg-white p-2 shadow animate-[popIn_300ms_cubic-bezier(0.34,1.56,0.64,1)]"
                />
              ) : (
                <div className="w-56 h-56 rounded-2xl bg-[var(--second-background-color)] flex items-center justify-center text-sm">
                  No QR available
                </div>
              )}
              <button
                onClick={downloadQr}
                disabled={!qr.img}
                className="mt-4 w-full max-w-sm py-2.5 rounded-xl bg-[var(--second-background-color)] font-medium text-sm
                           shadow transition hover:scale-[1.02] active:scale-95 disabled:opacity-50"
              >
                <i className="fa-solid fa-download mr-2" />Download QR
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/*   Animated Popup (success / error) */
function PopupModal({ open, onClose, type = 'success', title, message }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  const ok = type === 'success';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60 animate-[popupBackdrop_220ms_ease-out]"
        onClick={onClose}
      />
      <div
        className="relative w-full max-w-sm rounded-3xl shadow-2xl p-6 text-center
                   bg-[var(--background-color)] text-[var(--text-color)]
                   animate-[popupCard_340ms_cubic-bezier(0.34,1.56,0.64,1)]"
      >
        <div className="relative mx-auto w-20 h-20 mb-4">
          <span
            className={`absolute inset-0 rounded-full ${ok ? 'bg-emerald-400/40' : 'bg-red-400/40'}
                        animate-[pulseRing_1.4s_ease-out_forwards]`}
          />
          <div
            className={`relative w-20 h-20 rounded-full flex items-center justify-center
                        ${ok ? 'bg-emerald-100' : 'bg-red-100'}
                        animate-[checkPop_500ms_cubic-bezier(0.34,1.56,0.64,1)]`}
          >
            {ok ? (
              <svg viewBox="0 0 52 52" className="w-10 h-10">
                <path
                  d="M14 27 L23 36 L40 18"
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="40"
                  strokeDashoffset="40"
                  style={{ animation: 'drawCheck 500ms 200ms ease-out forwards' }}
                />
              </svg>
            ) : (
              <i className="fa-solid fa-xmark text-red-500 text-3xl" />
            )}
          </div>
        </div>

        <h3 className="text-lg font-bold">{title}</h3>
        <p className="text-sm mt-2 opacity-80 leading-relaxed">{message}</p>

        <button
          onClick={onClose}
          className={`mt-6 w-full py-2.5 rounded-xl font-medium text-sm cursor-pointer
                     transition hover:scale-[1.05] active:scale-95 bg-[var(--second-background-color)]
                    `}
        >
          OK
        </button>
      </div>
    </div>
  );
}

/*   Logout confirm modal */
function LogoutModal({ open, onClose, onConfirm, name }) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!open) setLeaving(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape' && !leaving) onClose?.(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, leaving, onClose]);

  const handleConfirm = () => {
    setLeaving(true);
    setTimeout(() => onConfirm?.(), 450);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div
        className={`absolute inset-0 bg-black/60 animate-[popupBackdrop_220ms_ease-out]
                    ${leaving ? 'opacity-0 transition-opacity duration-300' : ''}`}
        onClick={() => !leaving && onClose?.()}
      />
      <div
        className={`relative w-full max-w-sm rounded-3xl shadow-2xl p-6 text-center
                   bg-[var(--background-color)] text-[var(--text-color)]
                   animate-[popupCard_340ms_cubic-bezier(0.34,1.56,0.64,1)]
                   ${leaving ? 'opacity-0 scale-95 transition-all duration-300' : ''}`}
      >
        <div className="relative mx-auto w-20 h-20 mb-4">
          <span className="absolute inset-0 rounded-full bg-red-400/40 animate-[pulseRing_1.4s_ease-out_forwards]" />
          <div className="relative w-20 h-20 rounded-full bg-red-100 flex items-center justify-center
                          animate-[checkPop_500ms_cubic-bezier(0.34,1.56,0.64,1)]">
            <i
              className="fa-solid fa-right-from-bracket text-red-500 text-2xl"
              style={{ animation: 'logoutArrow 900ms ease-in-out infinite' }}
            />
          </div>
        </div>

        <h3 className="text-lg font-bold">Log out?</h3>
        <p className="text-sm mt-2 opacity-80 leading-relaxed">
          Are you sure you want to log out,{' '}
          <span className="">{name}</span>?
        </p>

        <div className="flex gap-2 mt-6">
          <button
            onClick={onClose}
            disabled={leaving}
            className="flex-1 py-2.5 rounded-xl font-medium text-sm
                        hover:bg-[var(--second-background-color)]
                       transition hover:scale-[1.02] active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={leaving}
            className="flex-1 py-2.5 rounded-xl font-medium text-sm text-white
                       bg-red-500 hover:bg-red-600 shadow
                       transition hover:scale-[1.02] active:scale-95 disabled:opacity-70
                       flex items-center justify-center gap-2 cursor-pointer"
          >
            {leaving ? (
              <>
                <i className="fa-solid fa-spinner fa-spin" />
                Logging out…
              </>
            ) : (
              <>
                <i className="fa-solid fa-right-from-bracket" />
                Logout
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}