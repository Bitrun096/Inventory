import { useEffect, useMemo, useState } from 'react';
import { API_BASE_URL } from '../config/api';
import Menu_controller_history from './Menu_controller_history';

const API_URL = `${API_BASE_URL}/api/menu-permissions`;
const IMG_BASE = API_BASE_URL;

const MENU_GROUPS = [
  {
    key: 'dashboard',
    items: [{ key: 'graph', label: 'Dashboard', icon: 'fa-solid fa-gauge' }],
  },
  {
    key: 'request',
    label: 'Request',
    items: [
      { key: 'request', label: 'Request Item', icon: 'fa-solid fa-list' },
      { key: 'approve', label: 'Approve', icon: 'fa-solid fa-list' },
    ],
  },
  {
    key: 'stationary',
    label: 'Stationaries',
    items: [
      { key: 'categories', label: 'Category', icon: 'fa-solid fa-list' },
      { key: 'stationary', label: 'Add Items', icon: 'fa-solid fa-box' },
      { key: 'withdraw', label: 'Withdraw Items', icon: 'fa-solid fa-list' },
      { key: 'restock_item', label: 'Restock Item', icon: 'fa-solid fa-boxes-stacked' },
    ],
  },
  {
    key: 'classroom',
    label: 'Classrooms',
    items: [
      { key: 'classroom', label: 'Add Classroom', icon: 'fa-solid fa-list' },
      { key: 'classroom_item', label: 'Add item in room', icon: 'fa-solid fa-box' },
    ],
  },
  {
    key: 'users',
    label: 'Users',
    items: [
      { key: 'accounts', label: 'Account', icon: 'fa-solid fa-user' },
      { key: 'departments', label: 'Department', icon: 'fa-solid fa-building' },
      { key: 'delete_history', label: 'Deletion History', icon: 'fa-solid fa-clock-rotate-left' },
    ],
  },
  {
    key: 'notifications',
    label: 'Notifications',
    items: [{ key: 'notification', label: 'Stock Alerts', icon: 'fa-solid fa-bell' }],
  },
];
const MENU_OPTIONS = MENU_GROUPS.flatMap((group) => group.items);

const getToken = () => localStorage.getItem('token') || '';

async function menuRequest(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: `Bearer ${getToken()}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.message || 'Request failed');
  }
  return data;
}

export default function Menu_controller() {
  const [accounts, setAccounts] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [menuKeys, setMenuKeys] = useState([]);
  const [search, setSearch] = useState('');
  const [menuSearch, setMenuSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState([]);
  const [tab, setTab] = useState('permissions');
  const [alertModal, setAlertModal] = useState({
    open: false,
    type: 'success',
    title: '',
    message: '',
  });

  const showAlert = (type, title, message) => {
    setAlertModal({ open: true, type, title, message });
  };

  const loadAccounts = async (query = '') => {
    setLoading(true);
    try {
      const data = await menuRequest(`/accounts${query ? `?search=${encodeURIComponent(query)}` : ''}`);
      setAccounts(data.data || []);
      if (!selectedId && data.data?.length) setSelectedId(data.data[0].id);
    } catch (error) {
      showAlert('error', 'Unable to load accounts', error.message);
    } finally {
      setLoading(false);
    }
  };

  const loadPermissions = async (accountId) => {
    if (!accountId) return;
    setLoading(true);
    try {
      const data = await menuRequest(`/account/${accountId}`);
      setMenuKeys(data.menu_keys || []);
    } catch (error) {
      showAlert('error', 'Unable to load permissions', error.message);
    } finally {
      setLoading(false);
    }
  };

  const loadHistory = async () => {
    try {
      const data = await menuRequest('/history');
      setHistory(data.data || []);
    } catch (error) {
      showAlert('error', 'Unable to load history', error.message);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  useEffect(() => {
    if (selectedId) loadPermissions(selectedId);
  }, [selectedId]);

  useEffect(() => {
    if (tab === 'history') loadHistory();
  }, [tab]);

  const filteredAccounts = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return accounts;
    return accounts.filter((account) =>
      `${account.fullname || ''} ${account.username || ''} ${account.email || ''}`
        .toLowerCase()
        .includes(query)
    );
  }, [accounts, search]);

  const filteredMenuGroups = useMemo(() => {
    const query = menuSearch.trim().toLowerCase();
    if (!query) return MENU_GROUPS;
    return MENU_GROUPS.map((group) => {
      const groupMatches = group.label?.toLowerCase().includes(query);
      const items = groupMatches
        ? group.items
        : group.items.filter((item) => item.label.toLowerCase().includes(query));
      return items.length ? { ...group, items } : null;
    }).filter(Boolean);
  }, [menuSearch]);

  const toggleMenu = (key) => {
    setMenuKeys((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    );
  };

  const save = async () => {
    if (!selectedId) return;
    setSaving(true);
    try {
      await menuRequest(`/account/${selectedId}`, {
        method: 'PUT',
        body: JSON.stringify({ menu_keys: menuKeys }),
      });
      await loadPermissions(selectedId);
      showAlert(
        'success',
        'Permissions saved',
        `Menu access for ${selectedAccount?.fullname || selectedAccount?.username || 'the account'} was updated successfully.`
      );
    } catch (error) {
      showAlert('error', 'Unable to save permissions', error.message);
    } finally {
      setSaving(false);
    }
  };

  const selectedAccount = accounts.find((account) => account.id === selectedId);
  const adminSelected = String(selectedAccount?.role || '').toLowerCase() === 'admin';

  return (
    <div className="space-y-4 animate-[fadeInCard_320ms_ease-out]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Menu Controller</h1>
          <p className="text-sm">Choose which menus each account can use</p>
        </div>
        <div className="flex rounded-xl bg-[var(--second-background-color)] p-1">
          <button
            onClick={() => setTab('permissions')}
            className={`px-4 py-2 rounded-lg text-sm transition-all duration-200 ${tab === 'permissions'
              ? 'bg-[var(--background-color)] shadow scale-[1.02]'
              : 'hover:bg-[var(--background-color)] cursor-pointer'
              }`}
          >
            Permissions
          </button>
          <button
            onClick={() => setTab('history')}
            className={`px-4 py-2 rounded-lg text-sm transition-all duration-200 ${tab === 'history'
              ? 'bg-[var(--background-color)] shadow scale-[1.02]'
              : 'hover:bg-[var(--background-color)] cursor-pointer'
              }`}
          >
            History
          </button>
        </div>
      </div>

      {tab === 'permissions' ? (
        <div className="grid lg:grid-cols-[340px_minmax(0,1fr)] gap-4 animate-[modalEnter_280ms_ease-out]">
          <div className="rounded-2xl text-[var(--text-color)] bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)] p-3 min-h-[420px]">
            <div className="relative mb-3">
              <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-xs" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search accounts"
                className="w-full rounded-xl bg-[var(--background-color)] pl-9 pr-3 py-2.5 text-sm outline-none"
              />
            </div>
            <div className="space-y-1 max-h-[520px] overflow-auto hide-scrollbar">
              {loading && accounts.length === 0 && (
                <div className="space-y-2 animate-pulse">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <div key={index} className="h-14 rounded-xl bg-[var(--background-color)]" />
                  ))}
                </div>
              )}
              {filteredAccounts.map((account) => (
                <button
                  key={account.id}
                  onClick={() => setSelectedId(account.id)}
                  className={`w-full rounded-xl px-3 py-3 text-left transition-all duration-200 cursor-pointer ${selectedId === account.id
                    ? 'bg-[var(--background-color)] shadow scale-[1.01]'
                    : 'hover:bg-[var(--background-color)]/60 hover:translate-x-1'
                    }`}
                >
                  <div className="flex items-center gap-3">
                    {account.profile_image ? (
                      <img
                        src={`${IMG_BASE}${account.profile_image}`}
                        alt={account.fullname || account.username}
                        className="w-11 h-11 rounded-full object-cover border-2 border-[var(--second-background-color)] shadow-sm shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-[var(--second-background-color)] border border-black/5
                                      flex items-center justify-center font-bold shadow-sm shrink-0">
                        {(account.fullname || account.username || '?').trim().charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-medium truncate">{account.fullname || account.username}</div>
                      <div className="text-xs  truncate">
                        {account.username} - {account.role}
                      </div>
                    </div>
                  </div>
                </button>
              ))}
              {!loading && filteredAccounts.length === 0 && (
                <p className="text-sm text-center py-8 ">No accounts found</p>
              )}
            </div>
          </div>

          <div className="relative rounded-2xl text-[var(--text-color)] bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)] p-4 overflow-hidden">
            {loading && accounts.length > 0 && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-[var(--second-background-color)]/75 backdrop-blur-[2px]">
                <div className="flex items-center gap-2 rounded-xl bg-[var(--background-color)] px-4 py-3 shadow-lg">
                  <i className="fa-solid fa-spinner fa-spin" />
                  <span className="text-sm">Loading permissions...</span>
                </div>
              </div>
            )}
            {selectedAccount ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {selectedAccount.profile_image ? (
                      <img
                        src={`${IMG_BASE}${selectedAccount.profile_image}`}
                        alt={selectedAccount.fullname || selectedAccount.username}
                        className="w-12 h-12 rounded-full object-cover border-2 border-[var(--background-color)] shadow-md shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-[var(--background-color)] border border-black/5
                                      flex items-center justify-center text-lg font-bold shadow-md shrink-0">
                        {(selectedAccount.fullname || selectedAccount.username || '?').trim().charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h2 className="font-bold truncate">{selectedAccount.fullname || selectedAccount.username}</h2>
                      <p className="text-xs  truncate">{selectedAccount.username} - {selectedAccount.role}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setMenuKeys(
                      menuKeys.length === MENU_OPTIONS.length
                        ? []
                        : MENU_OPTIONS.map((item) => item.key)
                    )}
                    disabled={adminSelected}
                    className="px-3 py-2 rounded-xl bg-[var(--background-color)] text-sm disabled:
                               transition hover:scale-[1.03] active:scale-95 cursor-pointer"
                  >
                    {menuKeys.length === MENU_OPTIONS.length ? 'Clear all' : 'Select all'}
                  </button>
                </div>

                {adminSelected && (
                  <div className="mb-4 rounded-xl bg-[var(--background-color)] px-4 py-3 text-sm">
                    Administrator accounts always have access to every menu.
                  </div>
                )}

                <div className="relative mb-4">
                  <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-xs" />
                  <input
                    value={menuSearch}
                    onChange={(event) => setMenuSearch(event.target.value)}
                    placeholder="Search menus"
                    aria-label="Search menus"
                    className="w-full rounded-xl bg-[var(--background-color)] pl-9 pr-9 py-2.5 text-sm outline-none"
                  />
                  {menuSearch && (
                    <button
                      type="button"
                      onClick={() => setMenuSearch('')}
                      aria-label="Clear menu search"
                      className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md opacity-60 transition hover:opacity-100"
                    >
                      <i className="fa-solid fa-xmark" />
                    </button>
                  )}
                </div>

                <div className="space-y-5">
                  {filteredMenuGroups.map((group) => (
                    <section key={group.key}>
                      {group.label && (
                        <h3 className="mb-2 text-sm font-bold opacity-80">{group.label}</h3>
                      )}
                      <div className="grid sm:grid-cols-2 gap-3">
                        {group.items.map((item, index) => {
                          const checked = adminSelected || menuKeys.includes(item.key);
                          return (
                            <label
                              key={item.key}
                              style={{ animation: `fadeInCard 280ms ease-out ${index * 45}ms both` }}
                              className={`flex items-center gap-3 rounded-xl px-4 py-3 transition-all duration-200 ${checked ? 'bg-[var(--background-color)] shadow' : 'bg-[var(--background-color)]'
                                } ${adminSelected ? 'cursor-not-allowed' : 'cursor-pointer hover:-translate-y-0.5 hover:shadow-md'}`}
                            >
                              <button
                                type="button"
                                role="switch"
                                aria-checked={checked}
                                aria-label={`${checked ? 'Disable' : 'Enable'} ${item.label}`}
                                onClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  if (!adminSelected) toggleMenu(item.key);
                                }}
                                disabled={adminSelected}
                                className={`relative w-9 h-5 rounded-full shrink-0 transition-colors duration-300 ${checked
                                  ? 'bg-emerald-500'
                                  : 'bg-gray-300'
                                  } ${adminSelected ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}
                              >
                                <span
                                  className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow
                                              transition-transform duration-300 ${checked ? 'translate-x-4' : 'translate-x-0'
                                    }`}
                                />
                              </button>
                              <i className={`${item.icon} w-5 text-center`} />
                              <span className="font-medium">{item.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                  {filteredMenuGroups.length === 0 && (
                    <p className="py-6 text-center text-sm">No menus found</p>
                  )}
                </div>

                {!adminSelected && (
                  <div className="mt-5 flex justify-end">
                    <button
                      onClick={save}
                      disabled={saving}
                      className="px-5 py-2.5 rounded-xl bg-[var(--second-background-color)] font-medium
                                 disabled: transition hover:scale-[1.03] active:scale-95 cursor-pointer
                                "
                    >
                      {saving && <i className="fa-solid fa-spinner fa-spin" />}
                      {saving ? 'Saving...' : 'Save permissions'}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm ">Select an account</p>
            )}
          </div>
        </div>
      ) : (
        <Menu_controller_history history={history} />
      )}

      <MenuMessageModal
        open={alertModal.open}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        onClose={() => setAlertModal((current) => ({ ...current, open: false }))}
      />

      <style>{`
        @keyframes fadeInCard {
          from { opacity: 0; transform: translateY(10px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes modalEnter {
          from { opacity: 0; transform: scale(0.97) translateY(8px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes popupBackdrop {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes popupCard {
          0% { transform: scale(0.75) translateY(20px); opacity: 0; }
          60% { transform: scale(1.04) translateY(0); opacity: 1; }
          100% { transform: scale(1) translateY(0); opacity: 1; }
        }
        @keyframes popIn {
          0% { transform: scale(0.6); opacity: 0; }
          60% { transform: scale(1.12); opacity: 1; }
          100% { transform: scale(1); }
        }
        @keyframes pulseRing {
          0% { transform: scale(0.85); opacity: 0.8; }
          80%, 100% { transform: scale(1.6); opacity: 0; }
        }
      `}</style>
    </div>
  );
}

function MenuMessageModal({ open, onClose, type = 'success', title, message }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  const isSuccess = type === 'success';

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-[popupBackdrop_220ms_ease-out]"
        onClick={onClose}
      />
      <div
        className="relative w-full max-w-sm rounded-3xl shadow-2xl p-6 text-center
                   bg-[var(--background-color)] text-[var(--text-color)]
                   animate-[popupCard_340ms_cubic-bezier(0.34,1.56,0.64,1)]"
      >
        <div className="relative mx-auto w-20 h-20 mb-4">
          <span
            className={`absolute inset-0 rounded-full ${isSuccess ? 'bg-emerald-400/40' : 'bg-red-400/40'
              } animate-[pulseRing_1.4s_ease-out_forwards]`}
          />
          <div
            className={`relative w-20 h-20 rounded-full flex items-center justify-center
                        ${isSuccess ? 'bg-emerald-100' : 'bg-red-100'}
                        animate-[popIn_500ms_cubic-bezier(0.34,1.56,0.64,1)]`}
          >
            <i
              className={`fa-solid text-3xl ${isSuccess ? 'fa-circle-check text-emerald-500' : 'fa-circle-xmark text-red-500'
                }`}
            />
          </div>
        </div>

        <h3 className="text-lg font-bold">{title}</h3>
        <p className="text-sm mt-2  leading-relaxed">{message}</p>

        <button
          onClick={onClose}
          className="mt-6 w-full py-2.5 rounded-xl font-medium text-sm
                     bg-[var(--second-background-color)] transition
                     hover:scale-[1.03] active:scale-95"
        >
          OK
        </button>
      </div>
    </div>
  );
}
