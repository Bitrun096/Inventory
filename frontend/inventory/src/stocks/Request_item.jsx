import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE_URL } from '../config/api';
import History_approve from './History_approve';

const API_BASE = API_BASE_URL;
const getToken = () => localStorage.getItem('token');

async function request(path, options = {}) {
    const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
            ...(options.headers || {}),
        },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) {
        throw new Error(json.message || `Request failed (${res.status})`);
    }
    return json;
}

const requestApi = {
    list: (params = {}) => {
        const q = new URLSearchParams(
            Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null))
        ).toString();
        return request(`/api/item-requests${q ? `?${q}` : ''}`);
    },
    getOne: (id) => request(`/api/item-requests/${id}`),
    markRequestNotificationsRead: (id) =>
        request(`/api/notifications/item-requests/request/${id}/read`, { method: 'PATCH' }),
    create: (payload) => request('/api/item-requests', { method: 'POST', body: JSON.stringify(payload) }),
};

const stationaryApi = {
    list: (params = {}) => {
        const q = new URLSearchParams(
            Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null))
        ).toString();
        return request(`/api/stationary${q ? `?${q}` : ''}`);
    },
};

const IMG_BASE = API_BASE_URL;
const buildImageUrl = (p) => {
    if (!p) return null;
    const s = String(p).replace(/\\/g, '/');
    return `${IMG_BASE}${s.startsWith('/') ? s : `/${s}`}`;
};

const emptyItem = {
    key: `${Date.now()}-${Math.random()}`,
    stationary_id: null,
    item_name: '',
    unit: '',
    price_per_unit: '',
    quantity: '',
    is_custom: true,
};

export default function Request_item({ initialRequestId, initialRequestNonce }) {
    // list state
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(9);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [statusFilter, setStatusFilter] = useState('');

    // create modal
    const [createOpen, setCreateOpen] = useState(false);
    const [items, setItems] = useState([{ ...emptyItem }]);
    const [note, setNote] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // stationary picker (per item)
    const [stationaryList, setStationaryList] = useState([]);
    const [stLoading, setStLoading] = useState(false);
    const [stSearch, setStSearch] = useState('');
    const [stOpenKey, setStOpenKey] = useState(null);
    const stBoxRef = useRef(null);

    // detail / history / alert / confirm
    const [detailModal, setDetailModal] = useState({ open: false, data: null });
    const [historyModal, setHistoryModal] = useState({ open: false, id: null, code: '' });
    const [alertModal, setAlertModal] = useState({ open: false, type: 'success', title: '', message: '' });

    const showAlert = useCallback((type, title, message) => {
        setAlertModal({ open: true, type, title, message });
    }, []);

    // debounce search
    useEffect(() => {
        const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 350);
        return () => clearTimeout(t);
    }, [search]);

    const fetchRequests = useCallback(async () => {
        setLoading(true);
        try {
            const res = await requestApi.list({
                page, limit, search: debouncedSearch, status: statusFilter, mine: '1',
            });
            setRequests(res.data || []);
            setTotal(res.pagination?.total || 0);
            setTotalPages(res.pagination?.totalPages || 1);
        } catch (e) {
            showAlert('error', 'Failed to load', e.message);
        } finally { setLoading(false); }
    }, [page, limit, debouncedSearch, statusFilter, showAlert]);

    useEffect(() => { fetchRequests(); }, [fetchRequests]);

    // fetch stationary list for picker (once)
    const fetchStationary = useCallback(async () => {
        setStLoading(true);
        try {
            const res = await stationaryApi.list({ page: 1, limit: 100 });
            setStationaryList(res.data || []);
        } catch { /* silent */ }
        finally { setStLoading(false); }
    }, []);

    useEffect(() => {
        if (createOpen) fetchStationary();
    }, [createOpen, fetchStationary]);
    useEffect(() => {
        const handleStockUpdate = () => fetchStationary();
        window.addEventListener('stock-alerts-updated', handleStockUpdate);
        return () => window.removeEventListener('stock-alerts-updated', handleStockUpdate);
    }, [fetchStationary]);

    // close picker on outside click
    useEffect(() => {
        if (!stOpenKey) return;
        const onDoc = (e) => {
            if (stBoxRef.current && !stBoxRef.current.contains(e.target)) {
                setStOpenKey(null);
                setStSearch('');
            }
        };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, [stOpenKey]);

    const filteredStationary = useMemo(() => {
        const q = stSearch.trim().toLowerCase();
        if (!q) return stationaryList;
        return stationaryList.filter(s =>
            String(s.name).toLowerCase().includes(q) ||
            String(s.sku || '').toLowerCase().includes(q) ||
            String(s.barcode || '').toLowerCase().includes(q)
        );
    }, [stationaryList, stSearch]);

    // item helpers
    const updateItem = (key, patch) =>
        setItems(prev => prev.map(it => it.key === key ? { ...it, ...patch } : it));

    const addItem = () =>
        setItems(prev => [...prev, { ...emptyItem, key: `${Date.now()}-${Math.random()}` }]);

    const removeItem = (key) =>
        setItems(prev => (prev.length <= 1 ? prev : prev.filter(it => it.key !== key)));

    const pickStationary = (key, s) => {
        updateItem(key, {
            stationary_id: s.id,
            item_name: s.name,
            unit: String(s.unit ?? '').trim(),
            price_per_unit: String(s.price_per_unit ?? '0'),
            quantity: '1',
            is_custom: false,
        });
        setStOpenKey(null);
        setStSearch('');
    };

    const clearStationary = (key) => {
        updateItem(key, {
            stationary_id: null,
            item_name: '',
            unit: '',
            price_per_unit: '',
            quantity: '',
            is_custom: true,
        });
    };

    const computedRowTotal = (it) => {
        const q = Number(it.quantity) || 0;
        const p = Number(it.price_per_unit) || 0;
        return +(q * p).toFixed(2);
    };

    const grandTotal = useMemo(
        () => items.reduce((sum, it) => sum + computedRowTotal(it), 0),
        [items]
    );

    const validateItems = () => {
        for (const it of items) {
            if (!it.item_name.trim()) return 'Item name is required for all rows';
            if (!(Number(it.quantity) > 0)) return 'Quantity must be > 0 for all rows';
            if (isNaN(Number(it.price_per_unit)) || Number(it.price_per_unit) < 0)
                return 'Price per unit must be >= 0';
        }
        return null;
    };

    const submitRequest = async (e) => {
        e.preventDefault();
        const err = validateItems();
        if (err) return showAlert('error', '', err);

        setSubmitting(true);
        try {
            const payload = {
                note: note.trim(),
                items: items.map(it => ({
                    stationary_id: it.stationary_id || null,
                    item_name: it.item_name.trim(),
                    unit: it.unit.trim(),
                    price_per_unit: Number(it.price_per_unit),
                    quantity: parseInt(it.quantity, 10),
                })),
            };
            const res = await requestApi.create(payload);
            setCreateOpen(false);
            setItems([{ ...emptyItem, key: `${Date.now()}-${Math.random()}` }]);
            setNote('');
            showAlert('success', 'Submitted', `Request ${res.data?.request_code || ''} submitted.`);
            setPage(1);
            fetchRequests();
        } catch (e2) {
            showAlert('error', 'Failed', e2.message);
        } finally { setSubmitting(false); }
    };

    // detail / history
    const showDetails = useCallback(async (r) => {
        try {
            const d = await requestApi.getOne(r.id);
            setDetailModal({ open: true, data: d.data });
            try {
                await requestApi.markRequestNotificationsRead(r.id);
                setRequests(current => current.map(request =>
                    String(request.id) === String(r.id)
                        ? { ...request, has_unread_notification: 0 }
                        : request
                ));
                window.dispatchEvent(new Event('request-notifications-updated'));
            } catch (notificationError) {
                console.error('[request-item/mark-notifications-read]', notificationError);
            }
        } catch (e) { showAlert('error', 'Failed', e.message); }
    }, [showAlert]);

    useEffect(() => {
        if (initialRequestId == null) return;
        showDetails({ id: initialRequestId });
    }, [initialRequestId, initialRequestNonce, showDetails]);

    const showHistory = (r) =>
        setHistoryModal({ open: true, id: r.id, code: r.request_code });

    // helpers
    const fmtMoney = (v) => {
        const n = Number(v);
        return isNaN(n) ? '—' : n.toFixed(2);
    };
    const fmtDate = (v) => {
        if (!v) return '—';
        const d = new Date(v);
        return isNaN(d) ? String(v) : d.toLocaleString();
    };
    const initials = (n) => (n || '?').trim().charAt(0).to();

    const statusBadge = (s) => ({
        pending: 'bg-amber-100 text-amber-700',
        approved: 'bg-emerald-100 text-emerald-700',
        rejected: 'bg-red-100 text-red-700',
        partial: 'bg-blue-100 text-blue-700',
    }[s] || 'bg-gray-100 text-gray-700');

    const pageNumbers = useMemo(() => {
        const arr = [], max = 5;
        let start = Math.max(1, page - Math.floor(max / 2));
        let end = Math.min(totalPages, start + max - 1);
        start = Math.max(1, end - max + 1);
        for (let i = start; i <= end; i++) arr.push(i);
        return arr;
    }, [page, totalPages]);

    return (
        <div className="min-h-screen rounded-xl p-4 md:p-8 text-[var(--text-color)] bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)]">
            <div className="max-w-7xl mx-auto">

                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
                    <div className="flex items-center gap-3">
                        <span className="p-3 rounded-xl bg-[var(--background-color)] flex items-center justify-center shadow-lg">
                            <i className="fa-solid fa-clipboard-list"></i>
                        </span>
                        <p className="text-sm bg-[var(--background-color)] p-2 rounded-lg inline-block mt-1">{total} total</p>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="relative">
                            <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2"></i>
                            <input
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder="Search request code or note..."
                                className="pl-10 pr-4 py-2.5 rounded-xl border border-[var(--background-color)] bg-[var(--background-color)] w-full sm:w-72 transition focus:outline-none focus:ring-2 focus:ring-[var(--background-color)]"
                            />
                        </div>
                        <select
                            value={statusFilter}
                            onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
                            className="px-3 py-2.5 rounded-xl bg-[var(--background-color)] text-sm cursor-pointer focus:outline-none"
                        >
                            <option value="">All status</option>
                            <option value="pending">Pending</option>
                            <option value="approved">Approved</option>
                            <option value="rejected">Rejected</option>
                        </select>
                        <button
                            onClick={() => { setCreateOpen(true); setItems([{ ...emptyItem, key: `${Date.now()}-${Math.random()}` }]); setNote(''); }}
                            className="px-4 py-2.5 bg-[var(--background-color)] rounded-xl font-medium cursor-pointer
                         flex items-center justify-center gap-2 shadow-lg hover:scale-105 active:scale-95 transition-transform"
                        >
                            <i className="fa-solid fa-plus"></i> New Request
                        </button>
                    </div>
                </div>

                {/* List */}
                {loading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {Array.from({ length: 6 }).map((_, i) => (
                            <div key={i} className="bg-[var(--background-color)] rounded-2xl p-5 shadow-sm animate-pulse h-48" />
                        ))}
                    </div>
                ) : requests.length === 0 ? (
                    <div className="bg-[var(--background-color)] rounded-2xl p-16 text-center shadow-sm">
                        <i className="fa-solid fa-inbox text-5xl mb-4 block "></i>
                        <p className="font-medium text-lg">No requests yet</p>
                        <p className="text-sm mt-1">Click “New Request” to create one.</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {requests.map((r, idx) => (
                            <div
                                key={r.id}
                                className="relative bg-[var(--background-color)] rounded-2xl shadow-sm hover:shadow-xl transition-all duration-300 hover:-translate-y-1 p-5"
                                style={{ animation: `fadeInCard 400ms ease-out ${idx * 40}ms both` }}
                            >
                                <div className="flex items-start justify-between gap-3 mb-3">
                                    <div className="min-w-0">
                                        <h3 className="font-bold">{r.request_code}</h3>
                                        <p className="text-xs mt-0.5">{fmtDate(r.created_at)}</p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {Number(r.has_unread_notification) === 1 && (
                                            <span
                                                className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-sm"
                                                title="Unread notification"
                                                aria-label="Unread notification"
                                            />
                                        )}
                                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium capitalize ${statusBadge(r.status)}`}>
                                            {r.status}
                                        </span>
                                    </div>
                                </div>

                                <div className="space-y-1.5 text-sm mb-4">
                                    <div className="flex items-center gap-2">
                                        <i className="fa-solid fa-user w-4"></i>
                                        <span className="truncate">{r.requested_by_name || r.requested_by_username || '—'}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <i className="fa-solid fa-boxes-stacked w-4"></i>
                                        <span>{r.total_items} item(s)</span>
                                    </div>
                                    {r.note && (
                                        <div className="flex items-start gap-2">
                                            <i className="fa-solid fa-note-sticky w-4 mt-0.5"></i>
                                            <span className="truncate text-xs">{r.note}</span>
                                        </div>
                                    )}
                                </div>

                                <div className="flex items-center gap-1.5 pt-3 border-t border-[var(--text-color)]/10">
                                    <button onClick={() => showDetails(r)}
                                        className="flex-1 h-9 rounded-lg bg-[var(--second-background-color)] text-xs font-medium
                               inline-flex items-center justify-center gap-1.5 hover:scale-105 cursor-pointer transition active:scale-95">
                                        <i className="fa-solid fa-eye"></i> Details
                                    </button>
                                    <button onClick={() => showHistory(r)}
                                        className="w-9 h-9 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-600
                               inline-flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
                                        title="History">
                                        <i className="fa-solid fa-clock-rotate-left text-sm"></i>
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* Pagination */}
                {!loading && requests.length > 0 && (
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-6 px-2 bg-[var(--background-color)] py-3 rounded-xl shadow-sm">
                        <div className="text-xs">
                            Showing <span>{total === 0 ? 0 : (page - 1) * limit + 1}</span> –{' '}
                            <span>{Math.min(page * limit, total)}</span> of <span>{total}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <select value={limit}
                                onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }}
                                className="text-xs px-2 py-1.5 rounded-lg bg-[var(--second-background-color)] cursor-pointer focus:outline-none">
                                {[6, 9, 12, 24].map(n => <option key={n} value={n}>{n} / page</option>)}
                            </select>
                            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}
                                className="w-8 h-8 rounded-lg border border-gray-200 bg-[var(--background-color)] hover:bg-[var(--second-background-color)] disabled: disabled:cursor-not-allowed flex items-center justify-center transition">
                                <i className="fa-solid fa-chevron-left text-xs"></i>
                            </button>
                            {pageNumbers.map(n => (
                                <button key={n} onClick={() => setPage(n)}
                                    className={`w-8 h-8 rounded-lg text-xs transition ${n === page ? 'bg-[var(--second-background-color)] shadow-lg' : 'border border-gray-200 bg-[var(--background-color)] hover:bg-[var(--second-background-color)]'}`}>
                                    {n}
                                </button>
                            ))}
                            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
                                className="w-8 h-8 rounded-lg border border-gray-200 bg-[var(--background-color)] hover:bg-[var(--second-background-color)] disabled: disabled:cursor-not-allowed flex items-center justify-center transition">
                                <i className="fa-solid fa-chevron-right text-xs"></i>
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* ============ CREATE MODAL ============ */}
            {createOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
                    style={{ animation: 'overlayFade 200ms ease-out' }}>
                    <div className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                        onClick={() => !submitting && setCreateOpen(false)} />
                    <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col overflow-hidden max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)]"
                        style={{ animation: 'modalEnter 300ms cubic-bezier(0.34, 1.56, 0.64, 1)' }}>
                        <div className="flex items-center justify-between px-5 sm:px-6 py-3 shrink-0 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)]">
                            <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
                                <span className="w-8 h-8 rounded-lg bg-[var(--background-color)] flex items-center justify-center">
                                    <i className="fa-solid fa-plus"></i>
                                </span>
                                New Item Request
                            </h2>
                            <button
                                onClick={() => !submitting && setCreateOpen(false)}
                                className="w-8 h-8 rounded-lg hover:bg-[var(--background-color)] flex items-center justify-center transition">
                                <i className="fa-solid fa-xmark"></i>
                            </button>
                        </div>

                        <form onSubmit={submitRequest} className="flex flex-col flex-1 min-h-0 bg-[var(--background-color)] rounded-b-2xl">
                            <div className="overflow-y-auto px-5 sm:px-6 py-4 flex-1">
                                {/* Note */}
                                <div className="mb-4">
                                    <label className="block text-sm font-medium mb-1">Note (optional)</label>
                                    <textarea rows={2} value={note} onChange={e => setNote(e.target.value)}
                                        className="w-full px-3 py-2.5 rounded-lg bg-[var(--second-background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--second-background-color)]
   focus:border-transparent text-sm transition"
                                        placeholder="Reason or notes..." />
                                </div>

                                {/* Items */}
                                <div className="space-y-3">
                                    {items.map((it, idx) => (
                                        <div key={it.key} className="rounded-xl bg-[var(--second-background-color)] p-3 relative">
                                            <div className="flex items-center justify-between mb-2">
                                                <p className="text-xs font-bold">Item #{idx + 1}</p>
                                                {items.length > 1 && (
                                                    <button type="button" onClick={() => removeItem(it.key)}
                                                        className="w-7 h-7 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center transition"
                                                        title="Remove">
                                                        <i className="fa-solid fa-trash text-xs"></i>
                                                    </button>
                                                )}
                                            </div>

                                            {/* Stationary picker */}
                                            <div className="relative mb-2" ref={stOpenKey === it.key ? stBoxRef : null}>
                                                <label className="block text-xs font-medium mb-1.5">
                                                    Select from Stationary or type the name item that you want to request.
                                                </label>
                                                <div
                                                    className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 cursor-text
                                                        bg-[var(--second-background-color)] text-sm transition-all duration-200
                                                        ${stOpenKey === it.key
                                                            ? 'bg-[var(--background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--background-color)] focus:border-transparent text-sm transition'
                                                            : 'bg-[var(--background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--background-color)] focus:border-transparent text-sm transition'}`}
                                                    onClick={() => setStOpenKey(it.key)}
                                                >
                                                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors
                                                        ${it.stationary_id ? 'bg-[var(--background-color)]' : 'bg-[var(--background-color)] '}`}>
                                                        <i className={`fa-solid ${stOpenKey === it.key ? 'fa-magnifying-glass' : 'fa-box'} text-xs`}></i>
                                                    </span>
                                                    <input
                                                        value={stOpenKey === it.key ? stSearch : (it.stationary_id ? it.item_name : '')}
                                                        onChange={(e) => {
                                                            setStSearch(e.target.value);
                                                            if (stOpenKey !== it.key) setStOpenKey(it.key);
                                                        }}
                                                        onFocus={() => setStOpenKey(it.key)}
                                                        placeholder={it.stationary_id ? it.item_name : 'Search stationary...'}
                                                        className="min-w-0 flex-1 bg-transparent outline-none text-sm "
                                                    />
                                                    {it.stationary_id && (
                                                        <button type="button"
                                                            onClick={(e) => { e.stopPropagation(); clearStationary(it.key); }}
                                                            className="w-7 h-7 rounded-lg bg-red-500 hover:bg-red-200 text-white flex items-center justify-center shrink-0 cursor-pointer transition"
                                                            title="Clear">
                                                            <i className="fa-solid fa-xmark text-xs"></i>
                                                        </button>
                                                    )}
                                                    <i className={`fa-solid fa-chevron-down text-[10px]  transition-transform duration-200 ${stOpenKey === it.key ? 'rotate-180' : ''}`}></i>
                                                </div>

                                                {stOpenKey === it.key && (
                                                    <div className="absolute z-30 left-0 right-0 mt-2 overflow-hidden rounded-xl border border-[var(--text-color)]/10
                                                        bg-[var(--background-color)] shadow-xl origin-top animate-[stationaryDropdownIn_180ms_ease-out]">
                                                        <div className="px-3 py-2 border-b border-[var(--text-color)]/10 flex items-center justify-between">
                                                            <span className="text-[10px] font-semibold  tracking-wide ">Stationary items</span>
                                                            {!stLoading && <span className="text-[10px] ">{filteredStationary.length} found</span>}
                                                        </div>
                                                        {stLoading ? (
                                                            <div className="px-3 py-5 text-xs flex items-center justify-center gap-2 ">
                                                                <i className="fa-solid fa-spinner fa-spin"></i> Loading stationary items…
                                                            </div>
                                                        ) : filteredStationary.length === 0 ? (
                                                            <div className="px-3 py-6 text-center">
                                                                <i className="fa-solid fa-box-open text-lg "></i>
                                                                <p className="mt-2 text-xs ">No stationary items found.</p>
                                                            </div>
                                                        ) : (
                                                            <div className="max-h-64 overflow-y-auto hide-scrollbar p-1">
                                                                {filteredStationary.map(s => {
                                                                    const isSelected = String(it.stationary_id) === String(s.id);
                                                                    return (
                                                                        <button key={s.id} type="button"
                                                                            onClick={() => pickStationary(it.key, s)}
                                                                            className={`w-full text-left px-2.5 py-2 rounded-lg cursor-pointer flex items-center gap-2.5
                                                                                transition-all duration-150 hover:translate-x-0.5
                                                                                ${isSelected
                                                                                    ? 'bg-[var(--second-background-color)]'
                                                                                    : 'hover:bg-[var(--second-background-color)]'}`}>
                                                                            <StationaryPickerThumb
                                                                                image={s.image}
                                                                                name={s.name}
                                                                                selected={isSelected}
                                                                            />
                                                                            <span className="min-w-0 flex-1">
                                                                                <span className="block truncate text-xs font-medium">{s.name}</span>
                                                                                <span className="mt-0.5 flex items-center gap-2 text-[10px] ">
                                                                                    <span>Stock: {s.quantity}  {s.unit && <span>{s.unit}</span>}</span>
                                                                                </span>
                                                                            </span>
                                                                            <span className="shrink-0 text-xs font-semibold">${fmtMoney(s.price_per_unit)}</span>
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>

                                            {/* Manual fields */}
                                            <div className="grid grid-cols-12 gap-2">
                                                <div className="col-span-12 sm:col-span-4">
                                                    <label className="block text-xs mb-1">Item name</label>
                                                    <input value={it.item_name}
                                                        onChange={e => updateItem(it.key, { item_name: e.target.value })}
                                                        readOnly={!!it.stationary_id}
                                                        className={`w-full px-3 py-2 rounded-lg bg-[var(--background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--background-color)]
   focus:border-transparent text-sm transition ${it.stationary_id ? '' : ''}`}
                                                        placeholder="e.g. A4 Paper" />
                                                </div>
                                                <div className="col-span-4 sm:col-span-2">
                                                    <label className="block text-xs mb-1">Price/unit</label>
                                                    <input type="number" step="0.01" min="0"
                                                        value={it.price_per_unit}
                                                        onChange={e => updateItem(it.key, { price_per_unit: e.target.value })}
                                                        className="w-full px-3 py-2 rounded-lg bg-[var(--background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--background-color)]
   focus:border-transparent text-sm transition" />
                                                </div>
                                                <div className="col-span-4 sm:col-span-2">
                                                    <label className="block text-xs mb-1">Qty</label>
                                                    <input type="number" min="1"
                                                        value={it.quantity}
                                                        onChange={e => updateItem(it.key, { quantity: e.target.value })}
                                                        className="w-full px-3 py-2 rounded-lg bg-[var(--background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--background-color)]
   focus:border-transparent text-sm transition" />
                                                </div>
                                                <div className="col-span-4 sm:col-span-2">
                                                    <label className="block text-xs mb-1">Unit</label>
                                                    <input value={it.unit}
                                                        onChange={e => updateItem(it.key, { unit: e.target.value })}
                                                        readOnly={!!it.stationary_id}
                                                        className={`w-full px-3 py-2 rounded-lg bg-[var(--background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--background-color)]
   focus:border-transparent text-sm transition ${it.stationary_id ? 'opacity-70 cursor-not-allowed' : ''}`}
                                                        placeholder="ឧ. កេស, ដើម, ដុំ" />
                                                </div>
                                                <div className="col-span-12 sm:col-span-2">
                                                    <label className="block text-xs mb-1">Total</label>
                                                    <div className="w-full px-3 py-2 rounded-lg bg-emerald-100 text-emerald-700 text-sm font-bold text-right">
                                                        ${fmtMoney(computedRowTotal(it))}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <button type="button" onClick={addItem}
                                    className="mt-3 w-full py-2.5 rounded-lg border-2 border-dashed border-[var(--second-background-color)] text-sm font-medium hover:bg-[var(--second-background-color)] transition flex items-center justify-center gap-2">
                                    <i className="fa-solid fa-plus"></i> Add another item
                                </button>

                                <div className="mt-4 rounded-xl bg-[var(--second-background-color)] p-4 flex items-center justify-between">
                                    <p className="text-sm font-medium">
                                        <i className="fa-solid fa-calculator mr-2"></i>Grand Total
                                    </p>
                                    <p className="text-2xl font-bold text-emerald-600 bg-green-200 p-1 rounded-sm">${fmtMoney(grandTotal)}</p>
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 px-5 sm:px-6 py-3 bg-[var(--background-color)] shrink-0">
                                <button type="button"
                                    onClick={() => !submitting && setCreateOpen(false)}
                                    className="px-4 py-2 rounded-lg hover:bg-[var(--second-background-color)] cursor-pointer font-medium transition hover:scale-105 active:scale-95">
                                    Cancel
                                </button>
                                <button type="submit" disabled={submitting}
                                    className="px-4 py-2 rounded-lg bg-[var(--second-background-color)] font-medium disabled: flex items-center gap-2 cursor-pointer shadow-lg transition hover:scale-105 active:scale-95">
                                    {submitting && <i className="fa-solid fa-spinner fa-spin"></i>}
                                    Submit Request
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ============ DETAIL MODAL ============ */}
            {detailModal.open && detailModal.data && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
                    style={{ animation: 'overlayFade 200ms ease-out' }}>
                    <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setDetailModal({ open: false, data: null })} />
                    <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
                        style={{ animation: 'modalEnter 300ms cubic-bezier(0.34, 1.56, 0.64, 1)' }}>
                        <div className="relative px-6 pt-6 pb-4 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)] rounded-t-2xl">
                            <button onClick={() => setDetailModal({ open: false, data: null })}
                                className="absolute top-4 right-4 w-8 h-8 rounded-lg text-white/80 hover:text-white hover:bg-white/20 transition flex items-center justify-center">
                                <i className="fa-solid fa-xmark"></i>
                            </button>
                            <h3 className="text-lg font-bold">{detailModal.data.request_code}</h3>
                            <p className="text-xs mt-1">{fmtDate(detailModal.data.created_at)}</p>
                            <span className={`inline-block mt-2 text-xs px-2 py-0.5 rounded-full capitalize ${statusBadge(detailModal.data.status)}`}>
                                {detailModal.data.status}
                            </span>
                        </div>
                        <div className="p-6 bg-[var(--background-color)] space-y-4">
                            <div className="flex items-center gap-3">
                                {detailModal.data.requested_by_image
                                    ? <img src={buildImageUrl(detailModal.data.requested_by_image)} alt="" className="w-10 h-10 rounded-full object-cover" />
                                    : <div className="w-10 h-10 rounded-full bg-[var(--second-background-color)] flex items-center justify-center font-bold">
                                        {initials(detailModal.data.requested_by_name)}
                                    </div>
                                }
                                <div>
                                    <p className="font-bold">{detailModal.data.requested_by_name || detailModal.data.requested_by_username}</p>
                                    <p className="text-xs">{detailModal.data.requested_by_department || '—'}</p>
                                </div>
                            </div>

                            <div>
                                <p className="text-xs mb-2">Items</p>
                                <div className="space-y-2">
                                    {(detailModal.data.items || []).map(it => (
                                        <div key={it.id} className="rounded-lg bg-[var(--second-background-color)] p-3 flex items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="font-bold">{it.item_name}</p>
                                                <p className="text-xs">
                                                    {it.quantity} {it.unit || ''} × ${fmtMoney(it.price_per_unit)}/unit
                                                    {it.is_custom ? ' ' : ''}
                                                </p>
                                            </div>
                                            <p className="font-bold text-emerald-600 bg-green-200 p-1 rounded-sm">${fmtMoney(it.total_price)}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {detailModal.data.note && (
                                <div>
                                    <p className="text-xs mb-1">Note</p>
                                    <p className="text-sm">{detailModal.data.note}</p>
                                </div>
                            )}
                            {detailModal.data.status === 'approved' && (
                                <div>
                                    <p className="text-xs mb-1">Approved by</p>
                                    <p className="text-sm font-medium">{detailModal.data.approved_by_name || '—'} · {fmtDate(detailModal.data.approved_at)}</p>
                                </div>
                            )}
                            {detailModal.data.status === 'rejected' && (
                                <div>
                                    <p className="text-xs mb-1">Rejected by</p>
                                    <p className="text-sm font-medium">{detailModal.data.rejected_by_name || '—'} · {fmtDate(detailModal.data.rejected_at)}</p>
                                    {detailModal.data.reject_reason && <p className="text-xs mt-1">Reason: {detailModal.data.reject_reason}</p>}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            <History_approve
                open={historyModal.open}
                requestId={historyModal.id}
                requestCode={historyModal.code}
                onClose={() => setHistoryModal({ open: false, id: null, code: '' })}
                fmtDate={fmtDate}
                initials={initials}
            />

            {/* ============ ALERT MODAL ============ */}
            <ModalShell
                open={alertModal.open}
                onClose={() => setAlertModal({ ...alertModal, open: false })}
                size="sm"
                hideClose
            >
                <div className="p-6 text-center bg-[var(--background-color)] rounded-2xl">
                    <div className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-4
                                     ${alertModal.type === 'success' ? 'bg-emerald-100' :
                            alertModal.type === 'error' ? 'bg-red-100' : 'bg-blue-100'}`}>
                        <i className={`fa-solid text-2xl ${alertModal.type === 'success' ? 'fa-circle-check text-emerald-500' :
                            alertModal.type === 'error' ? 'fa-circle-xmark text-red-500' : 'fa-circle-info text-blue-500'}`}></i>
                    </div>
                    <h3 className="text-lg font-bold">{alertModal.title}</h3>
                    <p className="text-sm mt-2 break-words">{alertModal.message}</p>
                    <button onClick={() => setAlertModal({ ...alertModal, open: false })}
                        className="mt-6 w-full py-2.5 bg-[var(--second-background-color)] rounded-lg font-medium text-sm transition hover:scale-105 active:scale-95 cursor-pointer">
                        OK
                    </button>
                </div>
            </ModalShell>

            <style>{`
        @keyframes fadeInCard {
          from { opacity: 0; transform: translateY(10px) scale(0.98); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes modalEnter {
          from { opacity: 0; transform: scale(0.95) translateY(10px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes stationaryDropdownIn {
          from { opacity: 0; transform: translateY(-6px) scale(0.98); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes overlayFade { from { opacity: 0; } to { opacity: 1; } }
      `}</style>
        </div>
    );
}

function StationaryPickerThumb({ image, name, selected }) {
    const [failed, setFailed] = useState(false);
    const imageUrl = buildImageUrl(image);

    return (
        <span className={`relative w-10 h-10 rounded-lg overflow-hidden flex items-center justify-center shrink-0
            ${selected ? '' : 'bg-[var(--second-background-color)] '}`}>
            {imageUrl && !failed ? (
                <img
                    src={imageUrl}
                    alt={name || 'Stationary item'}
                    loading="lazy"
                    className="w-full h-full object-cover"
                    onError={() => setFailed(true)}
                />
            ) : (
                <i className="fa-solid fa-box text-xs" aria-hidden="true"></i>
            )}
        </span>
    );
}

function ModalShell({ open, onClose, children, size = 'md', hideClose = false, fitScreen = false }) {
    useEffect(() => {
        if (!open) return;
        const onKey = (event) => {
            if (event.key === 'Escape' && onClose) onClose();
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [open, onClose]);

    if (!open) return null;
    const sizeClass = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl', xl: 'max-w-4xl' }[size] || 'max-w-lg';

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
            style={{ animation: 'overlayFade 200ms ease-out' }}>
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => !hideClose && onClose?.()} />
            <div className={`relative bg-white rounded-2xl shadow-2xl w-full ${sizeClass} flex flex-col overflow-hidden
                             ${fitScreen ? 'max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)]' : 'max-h-[90vh]'}`}
                style={{ animation: 'modalEnter 300ms cubic-bezier(0.34, 1.56, 0.64, 1)' }}>
                {children}
            </div>
        </div>
    );
}