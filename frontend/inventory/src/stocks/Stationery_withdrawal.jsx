import React, { useEffect, useMemo, useRef, useState } from 'react';
import History_stationery_withdrawal from './History_stationery_withdrawal';
import { API_BASE_URL } from '../config/api';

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

const withdrawalApi = {
    list: (params = {}) => {
        const q = new URLSearchParams(
            Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null))
        ).toString();
        return request(`/api/withdrawals${q ? `?${q}` : ''}`);
    },
    getOne: (id) => request(`/api/withdrawals/${id}`),
    getHistory: (id) => request(`/api/withdrawals/${id}/history`),
    create: (data) => request('/api/withdrawals', { method: 'POST', body: JSON.stringify(data) }),
    remove: (id) => request(`/api/withdrawals/${id}`, { method: 'DELETE' }),
};

const IMG_BASE = API_BASE_URL;
function buildImageUrl(path) {
    if (!path) return null;
    const p = String(path).replace(/\\/g, '/');
    return `${IMG_BASE}${p.startsWith('/') ? p : `/${p}`}`;
}

// ================= Searchable select hook =================
function useSearchableSelect({ endpoint, labelKey = 'name', valueKey = 'id', disabled }) {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(false);
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const boxRef = useRef(null);

    useEffect(() => {
        if (disabled) return;
        let cancel = false;
        (async () => {
            setLoading(true);
            try {
                const res = await request(`${endpoint}?limit=200`);
                if (!cancel) setItems(res.data || []);
            } catch { /* silent */ }
            finally { if (!cancel) setLoading(false); }
        })();
        return () => { cancel = true; };
    }, [endpoint, disabled]);

    useEffect(() => {
        if (!open) return;
        const onDoc = (e) => {
            if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
        };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, [open]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return items;
        return items.filter(i => String(i[labelKey]).toLowerCase().includes(q));
    }, [items, search, labelKey]);

    return {
        items, setItems, loading, open, setOpen, search, setSearch, filtered, boxRef,
        labelKey, valueKey,
    };
}

// ================= Component =================
const emptyForm = {
    account_id: '',
    department_id: '',
    notes: '',
    items: [], // [{ stationary_id, quantity }]
};

export default function Stationery_withdrawal() {
    const [withdrawals, setWithdrawals] = useState([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(9);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(1);

    const [formModal, setFormModal] = useState({ open: false, editId: null });
    const [form, setForm] = useState(emptyForm);
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);

    const [stationaryList, setStationaryList] = useState([]);
    const [stationaryLoading, setStationaryLoading] = useState(false);

    const [itemPicker, setItemPicker] = useState({ open: false, search: '' });

    const [detailModal, setDetailModal] = useState({ open: false, data: null, loading: false });
    const [historyModal, setHistoryModal] = useState({ open: false, id: null });
    const [confirmModal, setConfirmModal] = useState({ open: false, id: null, name: '', loading: false });
    const [alertModal, setAlertModal] = useState({ open: false, type: 'success', title: '', message: '' });

    // Searchable selects
    const accountSel = useSearchableSelect({
        endpoint: '/api/accounts',
        labelKey: 'fullname',
        valueKey: 'id',
    });
    const deptSel = useSearchableSelect({
        endpoint: '/api/departments',
        labelKey: 'name',
        valueKey: 'id',
    });

    useEffect(() => { fetchWithdrawals(); /* eslint-disable-next-line */ }, [page, limit, debouncedSearch]);

    useEffect(() => {
        const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 350);
        return () => clearTimeout(t);
    }, [search]);

    const fetchWithdrawals = async () => {
        setLoading(true);
        try {
            const res = await withdrawalApi.list({ page, limit, search: debouncedSearch });
            setWithdrawals(res.data || []);
            setTotal(res.pagination?.total || 0);
            setTotalPages(res.pagination?.totalPages || 1);
        } catch (e) {
            showAlert('error', 'Failed to load', e.message);
        } finally { setLoading(false); }
    };

    const fetchStationary = async () => {
        setStationaryLoading(true);
        try {
            const res = await request('/api/stationary?limit=200');
            setStationaryList(res.data || []);
        } catch (e) {
            showAlert('error', 'Failed to load stationary', e.message);
        } finally { setStationaryLoading(false); }
    };

    const showAlert = (type, title, message) =>
        setAlertModal({ open: true, type, title, message });

    // ---- Form ----
    const openCreate = () => {
        setForm(emptyForm);
        setErrors({});
        accountSel.setSearch(''); deptSel.setSearch('');
        setItemPicker({ open: false, search: '' });
        fetchStationary();
        setFormModal({ open: true, editId: null });
    };

    const addItemToForm = (st) => {
        if (!st) return;
        if (Number(st.quantity) <= 0) {
            showAlert('error', 'Out of stock', `"${st.name}" has no stock.`);
            return;
        }
        setForm(prev => {
            if (prev.items.find(i => i.stationary_id === st.id)) return prev; // already added
            return { ...prev, items: [...prev.items, { stationary_id: st.id, quantity: 0 }] };
        });
        setItemPicker({ open: false, search: '' });
    };

    const removeItem = (stationary_id) => {
        setForm(prev => ({ ...prev, items: prev.items.filter(i => i.stationary_id !== stationary_id) }));
    };

    // Clamp qty to [0, available]; empty/NaN → 0; never removes the row.
    const updateItemQty = (stationary_id, qty) => {
        const st = stationaryList.find(s => s.id === stationary_id);
        if (!st) return;

        const raw = qty === '' || qty === null || qty === undefined ? '' : String(qty);
        let q = raw === '' ? 0 : parseInt(raw, 10);
        if (isNaN(q)) q = 0;
        if (q < 0) q = 0;

        if (q > Number(st.quantity)) {
            showAlert('error', 'Not enough stock', `Available: ${st.quantity}`);
            return;
        }

        setForm(prev => ({
            ...prev,
            items: prev.items.map(i =>
                i.stationary_id === stationary_id ? { ...i, quantity: q } : i
            ),
        }));
    };

    // Totals
    const itemRows = useMemo(() => {
        return form.items.map(i => {
            const st = stationaryList.find(s => s.id === i.stationary_id);
            const unit = Number(st?.price_per_unit ?? 0);
            return {
                ...i,
                name: st?.name || '(deleted)',
                barcode: st?.barcode,
                sku: st?.sku,
                unit_price: unit,
                line_total: +(unit * i.quantity).toFixed(2),
                available: st?.quantity ?? 0,
                image: st?.image,
            };
        });
    }, [form.items, stationaryList]);

    const grandTotal = useMemo(
        () => itemRows.reduce((a, b) => a + b.line_total, 0).toFixed(2),
        [itemRows]
    );
    const grandItems = useMemo(
        () => itemRows.reduce((a, b) => a + b.quantity, 0),
        [itemRows]
    );

    const validate = () => {
        const e = {};
        if (!form.account_id) e.account_id = 'Required';
        if (!form.department_id) e.department_id = 'Required';
        if (!form.items.length) e.items = 'Add at least one item';
        else if (form.items.some(i => !i.quantity || i.quantity <= 0)) {
            e.items = 'Set a quantity greater than 0 for every item';
        }
        setErrors(e);
        return !Object.keys(e).length;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!validate()) return;

        const validItems = form.items.filter(i => i.quantity > 0);
        if (!validItems.length) {
            showAlert('error', 'Invalid', 'Every item needs quantity ≥ 1.');
            return;
        }

        setSubmitting(true);
        try {
            const payload = {
                account_id: Number(form.account_id),
                department_id: Number(form.department_id),
                notes: form.notes?.trim() || null,
                items: validItems.map(i => ({
                    stationary_id: i.stationary_id,
                    quantity: i.quantity,
                })),
            };
            await withdrawalApi.create(payload);
            setFormModal({ open: false, editId: null });
            showAlert('success', 'Withdrawal created', `Withdrew ${grandItems} item(s). Stock deducted.`);
            await Promise.all([fetchWithdrawals(), fetchStationary()]);
        } catch (err) {
            showAlert('error', 'Failed', err.message);
        } finally { setSubmitting(false); }
    };

    // ---- Delete / Details / History ----
    const askDelete = (w) =>
        setConfirmModal({ open: true, id: w.id, name: w.account_name || `#${w.id}`, loading: false });

    const doDelete = async () => {
        setConfirmModal(c => ({ ...c, loading: true }));
        try {
            await withdrawalApi.remove(confirmModal.id);
            const nm = confirmModal.name;
            setConfirmModal({ open: false, id: null, name: '', loading: false });
            showAlert('success', 'Deleted', `Withdrawal for "${nm}" deleted. Stock restored.`);
            if (withdrawals.length === 1 && page > 1) setPage(p => p - 1);
            else await fetchWithdrawals();
            await fetchStationary();
        } catch (e) {
            setConfirmModal(c => ({ ...c, loading: false }));
            showAlert('error', 'Failed', e.message);
        }
    };

    const showDetails = async (w) => {
        setDetailModal({ open: true, data: null, loading: true });
        try {
            const d = await withdrawalApi.getOne(w.id);
            setDetailModal({ open: true, data: d.data || d, loading: false });
        } catch (e) {
            setDetailModal({ open: false, data: null, loading: false });
            showAlert('error', 'Failed', e.message);
        }
    };

    const showHistory = (w) => setHistoryModal({ open: true, id: w.id });

    // ---- Helpers ----
    const initials = (name) => (name || '?').trim().charAt(0).toUpperCase();
    const fmtDate = (v) => {
        if (!v) return '—';
        const d = new Date(v);
        return isNaN(d) ? String(v) : d.toLocaleString();
    };
    const fmtMoney = (v) => {
        const n = Number(v);
        return isNaN(n) ? '—' : n.toFixed(2);
    };

    const pageNumbers = useMemo(() => {
        const arr = [], max = 5;
        let start = Math.max(1, page - Math.floor(max / 2));
        let end = Math.min(totalPages, start + max - 1);
        start = Math.max(1, end - max + 1);
        for (let i = start; i <= end; i++) arr.push(i);
        return arr;
    }, [page, totalPages]);

    const filteredStationaryForPicker = useMemo(() => {
        const q = itemPicker.search.trim().toLowerCase();
        if (!q) return stationaryList;
        return stationaryList.filter(s =>
            String(s.name).toLowerCase().includes(q) ||
            String(s.barcode || '').toLowerCase().includes(q) ||
            String(s.sku || '').toLowerCase().includes(q)
        );
    }, [stationaryList, itemPicker.search]);

    // Selected values helpers
    const selectedAccount = accountSel.items.find(a => String(a.id) === String(form.account_id));
    const selectedDept = deptSel.items.find(d => String(d.id) === String(form.department_id));

    return (
        <div className="min-h-screen rounded-xl p-4 md:p-8 text-[var(--text-color)] bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)]">
            <div className="max-w-7xl mx-auto">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
                    <div className="flex items-center gap-3">
                        <span className="p-3 rounded-xl bg-[var(--background-color)] flex items-center justify-center shadow-lg">
                            <i className="fa-solid fa-boxes-packing"></i>
                        </span>
                        <p className="text-sm bg-[var(--background-color)] p-2 rounded-lg">{total} total</p>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="relative">
                            <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2"></i>
                            <input
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder="Search withdrawals..."
                                className="pl-10 pr-4 py-2.5 rounded-xl border border-[var(--background-color)] bg-[var(--background-color)] w-full sm:w-72 transition focus:outline-none focus:ring-2 focus:ring-[var(--background-color)]"
                            />
                        </div>
                        <button
                            onClick={openCreate}
                            className="px-4 py-2.5 bg-[var(--background-color)] rounded-xl font-medium cursor-pointer
                         flex items-center justify-center gap-2 shadow-lg hover:scale-105 active:scale-95 transition-transform"
                        >
                            <i className="fa-solid fa-plus"></i> New Withdrawal
                        </button>
                    </div>
                </div>

                {/* Card grid */}
                {loading ? (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
                        {Array.from({ length: 6 }).map((_, i) => (
                            <div key={i} className="bg-[var(--background-color)] rounded-2xl p-5 shadow-sm animate-pulse">
                                <div className="h-4 bg-[var(--second-background-color)] rounded w-3/4 mb-2" />
                                <div className="h-3 bg-[var(--second-background-color)] rounded w-1/2" />
                            </div>
                        ))}
                    </div>
                ) : withdrawals.length === 0 ? (
                    <div className="bg-[var(--background-color)] rounded-2xl p-16 text-center shadow-sm">
                        <i className="fa-solid fa-inbox text-5xl mb-4 block opacity-50"></i>
                        <p className="font-medium text-lg">No withdrawals found</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
                        {withdrawals.map((w, idx) => (
                            <div
                                key={w.id}
                                className="group relative bg-[var(--background-color)] rounded-2xl shadow-sm hover:shadow-xl
                           transition-all duration-300 hover:-translate-y-1 overflow-hidden"
                                style={{ animation: `fadeInCard 400ms ease-out ${idx * 40}ms both` }}
                            >
                                <div className="p-5">
                                    <div className="flex items-start gap-3 mb-3">
                                        {w.account_image ? (
                                            <img
                                                src={buildImageUrl(w.account_image)}
                                                alt=""
                                                className="w-12 h-12 rounded-full object-cover border-2 border-white shadow-md shrink-0"
                                            />
                                        ) : (
                                            <div className="w-12 h-12 rounded-full bg-[var(--second-background-color)]
                                            flex items-center justify-center text-lg font-bold shadow-md shrink-0">
                                                {initials(w.account_name)}
                                            </div>
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <h3 className="font-bold ">{w.account_name || '(deleted)'}</h3>
                                            <p className="text-[11px] ">@{w.account_username}</p>
                                            <p className="text-[11px]  mt-0.5">
                                                <i className="fa-solid fa-building mr-1"></i>
                                                {w.department_name || '—'}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-1.5 mb-3 text-[11px]">
                                        <div className="rounded-lg bg-[var(--second-background-color)] px-2 py-1.5">
                                            <p className="text-[9px]">Items</p>
                                            <p className="font-bold">{w.total_items}</p>
                                        </div>
                                        <div className="rounded-lg bg-green-200 px-2 py-1.5">
                                            <p className="text-[9px] text-emerald-600">Total</p>
                                            <p className="font-bold text-emerald-600">${fmtMoney(w.total_price)}</p>
                                        </div>
                                    </div>

                                    <p className="text-[11px] mb-3 ">
                                        <i className="fa-regular fa-clock mr-1"></i>
                                        {fmtDate(w.created_at)}
                                    </p>

                                    <div className="flex items-center gap-1.5 pt-3 border-t border-[var(--text-color)]/10">
                                        <button onClick={() => showDetails(w)}
                                            className="flex-1 h-9 rounded-lg bg-[var(--second-background-color)] text-xs font-medium
                                 inline-flex items-center justify-center gap-1.5 hover:scale-105 cursor-pointer transition active:scale-95">
                                            <i className="fa-solid fa-eye"></i> Details
                                        </button>
                                        <button onClick={() => showHistory(w)}
                                            className="w-9 h-9 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-600
                                 inline-flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
                                            title="History">
                                            <i className="fa-solid fa-clock-rotate-left text-sm"></i>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* Pagination */}
                {!loading && withdrawals.length > 0 && (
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
                                className="w-8 h-8 rounded-lg border border-gray-200 bg-[var(--background-color)]
                           hover:bg-[var(--second-background-color)] disabled:opacity-40 disabled:cursor-not-allowed
                           flex items-center justify-center transition">
                                <i className="fa-solid fa-chevron-left text-xs"></i>
                            </button>
                            {pageNumbers.map(n => (
                                <button key={n} onClick={() => setPage(n)}
                                    className={`w-8 h-8 rounded-lg text-xs transition ${n === page
                                        ? 'bg-[var(--second-background-color)] shadow-lg'
                                        : 'border border-gray-200 bg-[var(--background-color)] hover:bg-[var(--second-background-color)]'}`}>
                                    {n}
                                </button>
                            ))}
                            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
                                className="w-8 h-8 rounded-lg border border-gray-200 bg-[var(--background-color)]
                           hover:bg-[var(--second-background-color)] disabled:opacity-40 disabled:cursor-not-allowed
                           flex items-center justify-center transition">
                                <i className="fa-solid fa-chevron-right text-xs"></i>
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* ============ FORM MODAL ============ */}
            <ModalShell
                open={formModal.open}
                onClose={() => !submitting && setFormModal({ open: false, editId: null })}
                size="xl"
                fitScreen
            >
                <div className="flex items-center justify-between px-5 sm:px-6 py-3 shrink-0 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)]">
                    <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
                        <span className="w-8 h-8 rounded-lg bg-[var(--background-color)] flex items-center justify-center">
                            <i className="fa-solid fa-boxes-packing"></i>
                        </span>
                        New Withdrawal
                    </h2>
                    <button
                        onClick={() => !submitting && setFormModal({ open: false, editId: null })}
                        className="w-8 h-8 rounded-lg hover:bg-[var(--background-color)] flex items-center justify-center transition">
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 bg-[var(--background-color)] rounded-b-2xl">
                    <div className="overflow-y-auto px-5 sm:px-6 py-4 flex-1">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Account (searchable) */}
                            <Field error={errors.account_id}>
                                <label>Account (who withdraws)</label>
                                <div className="relative" ref={accountSel.boxRef}>
                                    <div
                                        className={`${input(errors.account_id)} flex items-center gap-2 cursor-text`}
                                        onClick={() => accountSel.setOpen(true)}
                                    >
                                        <i className="fa-solid fa-user text-xs "></i>
                                        <input
                                            value={accountSel.open ? accountSel.search : (selectedAccount?.fullname || '')}
                                            onChange={(e) => {
                                                accountSel.setSearch(e.target.value);
                                                if (!accountSel.open) accountSel.setOpen(true);
                                            }}
                                            onFocus={() => accountSel.setOpen(true)}
                                            placeholder={selectedAccount?.fullname || 'Search account...'}
                                            className="flex-1 bg-transparent outline-none text-sm min-w-0"
                                        />
                                        {form.account_id && (
                                            <button type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setForm({ ...form, account_id: '' });
                                                    accountSel.setSearch('');
                                                }}
                                                className="w-5 h-5 rounded-full hover:bg-black/10 flex items-center justify-center shrink-0"
                                                title="Clear">
                                                <i className="fa-solid fa-xmark text-[10px]"></i>
                                            </button>
                                        )}
                                        <i className={`fa-solid fa-chevron-down text-[10px]  transition-transform ${accountSel.open ? 'rotate-180' : ''}`}></i>
                                    </div>
                                    {accountSel.open && (
                                        <div className="absolute z-30 left-0 right-0 mt-1 bg-[var(--second-background-color)] rounded-lg shadow-2xl
                                            max-h-56 overflow-y-auto hide-scrollbar animate-[popIn_150ms_ease-out]">
                                            {accountSel.loading ? (
                                                <div className="px-3 py-3 text-xs flex items-center gap-2">
                                                    <i className="fa-solid fa-spinner fa-spin"></i> Loading…
                                                </div>
                                            ) : accountSel.filtered.length === 0 ? (
                                                <div className="px-3 py-3 text-xs">No accounts.</div>
                                            ) : (
                                                accountSel.filtered.map(a => {
                                                    const selected = String(form.account_id) === String(a.id);
                                                    return (
                                                        <button key={a.id} type="button"
                                                            onClick={() => {
                                                                setForm({ ...form, account_id: a.id });
                                                                accountSel.setSearch('');
                                                                accountSel.setOpen(false);
                                                            }}
                                                            className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 hover:scale-105 transition
                                                    ${selected ? 'bg-[var(--second-background-color)] font-medium' : ''}`}>
                                                            <span className=" flex items-center gap-2">
                                                                <i className="fa-solid fa-user text-xs"></i>
                                                                {a.fullname} <span className="">@{a.username}</span>
                                                            </span>
                                                            {selected && <i className="fa-solid fa-check text-xs"></i>}
                                                        </button>
                                                    );
                                                })
                                            )}
                                        </div>
                                    )}
                                </div>
                            </Field>

                            {/* Department (searchable) */}
                            <Field error={errors.department_id}>
                                <label>Department</label>
                                <div className="relative" ref={deptSel.boxRef}>
                                    <div
                                        className={`${input(errors.department_id)} flex items-center gap-2 cursor-text`}
                                        onClick={() => deptSel.setOpen(true)}
                                    >
                                        <i className="fa-solid fa-building text-xs "></i>
                                        <input
                                            value={deptSel.open ? deptSel.search : (selectedDept?.name || '')}
                                            onChange={(e) => {
                                                deptSel.setSearch(e.target.value);
                                                if (!deptSel.open) deptSel.setOpen(true);
                                            }}
                                            onFocus={() => deptSel.setOpen(true)}
                                            placeholder={selectedDept?.name || 'Search department...'}
                                            className="flex-1 bg-transparent outline-none text-sm min-w-0"
                                        />
                                        {form.department_id && (
                                            <button type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setForm({ ...form, department_id: '' });
                                                    deptSel.setSearch('');
                                                }}
                                                className="w-5 h-5 rounded-full hover:bg-black/10 flex items-center justify-center shrink-0">
                                                <i className="fa-solid fa-xmark text-[10px]"></i>
                                            </button>
                                        )}
                                        <i className={`fa-solid fa-chevron-down text-[10px]  transition-transform ${deptSel.open ? 'rotate-180' : ''}`}></i>
                                    </div>
                                    {deptSel.open && (
                                        <div className="absolute z-30 left-0 right-0 mt-1 bg-[var(--second-background-color)] rounded-lg shadow-2xl
                                            max-h-56 overflow-y-auto hide-scrollbar animate-[popIn_150ms_ease-out]">
                                            {deptSel.loading ? (
                                                <div className="px-3 py-3 text-xs flex items-center gap-2">
                                                    <i className="fa-solid fa-spinner fa-spin"></i> Loading…
                                                </div>
                                            ) : deptSel.filtered.length === 0 ? (
                                                <div className="px-3 py-3 text-xs">No departments.</div>
                                            ) : (
                                                deptSel.filtered.map(d => {
                                                    const selected = String(form.department_id) === String(d.id);
                                                    return (
                                                        <button key={d.id} type="button"
                                                            onClick={() => {
                                                                setForm({ ...form, department_id: d.id });
                                                                deptSel.setSearch('');
                                                                deptSel.setOpen(false);
                                                            }}
                                                            className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 hover:scale-105 transition
                                                    ${selected ? 'bg-[var(--second-background-color)] font-medium' : ''}`}>
                                                            <span className=" flex items-center gap-2">
                                                                <i className="fa-solid fa-building text-xs"></i>
                                                                {d.name}
                                                            </span>
                                                            {selected && <i className="fa-solid fa-check text-xs"></i>}
                                                        </button>
                                                    );
                                                })
                                            )}
                                        </div>
                                    )}
                                </div>
                            </Field>

                            {/* Notes */}
                            <Field className="md:col-span-2">
                                <label>Notes</label>
                                <textarea rows="2" value={form.notes}
                                    onChange={e => setForm({ ...form, notes: e.target.value })}
                                    className={input()} placeholder="Optional" />
                            </Field>

                            {/* Items picker */}
                            <div className="md:col-span-2">
                                <div className="flex items-center justify-between mb-2">
                                    <label className="text-sm font-medium">Items</label>
                                    <button type="button"
                                        onClick={() => setItemPicker({ open: true, search: '' })}
                                        className="px-3 py-1.5 rounded-lg bg-[var(--second-background-color)] text-xs font-medium
                               flex items-center gap-1.5 hover:scale-105 active:scale-95 transition">
                                        <i className="fa-solid fa-plus"></i> Add Item
                                    </button>
                                </div>

                                {errors.items && (
                                    <p className="text-xs text-red-500 mb-2">{errors.items}</p>
                                )}

                                <div className="rounded-xl border border-[var(--second-background-color)] overflow-hidden">
                                    {itemRows.length === 0 ? (
                                        <div className="p-6 text-center text-sm ">
                                            No items added yet.
                                        </div>
                                    ) : (
                                        <table className="w-full text-sm">
                                            <thead className="bg-[var(--second-background-color)]">
                                                <tr>
                                                    <th className="text-left px-3 py-2">Item</th>
                                                    <th className="text-right px-3 py-2 w-16">Price</th>
                                                    <th className="text-center px-3 py-2 w-32">Qty</th>
                                                    <th className="text-right px-3 py-2 w-24">Total</th>
                                                    <th className="w-10"></th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {itemRows.map(r => (
                                                    <tr key={r.stationary_id} className="border-t border-[var(--second-background-color)]">
                                                        <td className="px-3 py-2">
                                                            <div className="flex items-center gap-2 min-w-0">
                                                                {r.image ? (
                                                                    <img src={buildImageUrl(r.image)} alt={r.name}
                                                                        className="w-10 h-10 rounded-lg object-cover shrink-0" />
                                                                ) : (
                                                                    <div className="w-10 h-10 rounded-lg bg-[var(--second-background-color)] flex items-center justify-center shrink-0">
                                                                        <i className="fa-solid fa-image opacity-50"></i>
                                                                    </div>
                                                                )}
                                                                <div className="min-w-0">
                                                                    <div className="font-medium ">{r.name}</div>
                                                                    <div className="text-[11px]  ">
                                                                        {r.barcode} {r.sku && `· ${r.sku}`} · Stock: {r.available}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className="text-right px-3 py-2">${fmtMoney(r.unit_price)}</td>
                                                        <td className="px-3 py-2">
                                                            <div className="flex items-center justify-center gap-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => updateItemQty(r.stationary_id, r.quantity - 1)}
                                                                    disabled={r.quantity <= 0}
                                                                    className="w-7 h-7 rounded-lg bg-[var(--second-background-color)] hover:scale-105 active:scale-95
                                                                               disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100
                                                                               inline-flex items-center justify-center transition"
                                                                    title="Decrease">
                                                                    <i className="fa-solid fa-minus text-[10px]"></i>
                                                                </button>

                                                                <input
                                                                    type="number"
                                                                    min="0"
                                                                    max={r.available}
                                                                    value={r.quantity === 0 ? '' : r.quantity}
                                                                    placeholder="0"
                                                                    onChange={(e) => updateItemQty(r.stationary_id, e.target.value)}
                                                                    className="w-12 text-center bg-[var(--second-background-color)] rounded-lg px-1 py-1 outline-none
                                                                               text-sm font-medium [appearance:textfield]
                                                                               [&::-webkit-outer-spin-button]:appearance-none
                                                                               [&::-webkit-inner-spin-button]:appearance-none"
                                                                />

                                                                <button
                                                                    type="button"
                                                                    onClick={() => updateItemQty(r.stationary_id, r.quantity + 1)}
                                                                    disabled={r.quantity >= r.available}
                                                                    className="w-7 h-7 rounded-lg bg-[var(--second-background-color)] hover:scale-105 active:scale-95
                                                                               disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100
                                                                               inline-flex items-center justify-center transition"
                                                                    title="Increase">
                                                                    <i className="fa-solid fa-plus text-[10px]"></i>
                                                                </button>
                                                            </div>
                                                        </td>
                                                        <td className="text-right px-3 py-2">
                                                            <span className="text-emerald-600 bg-emerald-100 px-1 rounded">
                                                                ${fmtMoney(r.line_total)}
                                                            </span>
                                                        </td>
                                                        <td className="px-2 py-2">
                                                            <button type="button"
                                                                onClick={() => removeItem(r.stationary_id)}
                                                                className="w-7 h-7 rounded-lg bg-red-50 text-red-600 hover:bg-red-100
                                                                           inline-flex items-center justify-center transition"
                                                                title="Remove">
                                                                <i className="fa-solid fa-xmark text-xs"></i>
                                                            </button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    )}
                                </div>

                                <div className="flex items-center justify-end gap-4 mt-3 text-sm">
                                    <div>Items: <span className="font-bold">{grandItems}</span></div>
                                    <div>Total: <span className="font-bold text-emerald-600 bg-emerald-100 px-1 rounded">${grandTotal}</span></div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 px-5 sm:px-6 py-3 bg-[var(--background-color)] shrink-0">
                        <button type="button"
                            onClick={() => !submitting && setFormModal({ open: false, editId: null })}
                            className="px-4 py-2 rounded-lg hover:bg-[var(--second-background-color)] cursor-pointer
                         font-medium transition hover:scale-105 active:scale-95">
                            Cancel
                        </button>
                        <button type="submit" disabled={submitting}
                            className="px-4 py-2 rounded-lg bg-[var(--second-background-color)]
                         font-medium disabled:opacity-50 flex items-center gap-2 cursor-pointer
                         shadow-lg transition hover:scale-105 active:scale-95">
                            {submitting && <i className="fa-solid fa-spinner fa-spin"></i>}
                            Submit Withdrawal
                        </button>
                    </div>
                </form>
            </ModalShell>

            {/* ============ ITEM PICKER MODAL ============ */}
            <ModalShell
                open={itemPicker.open}
                onClose={() => setItemPicker({ open: false, search: '' })}
                size="lg"
                fitScreen
            >
                <div className="flex items-center justify-between px-5 py-3 bg-[var(--second-background-color)] rounded-t-2xl">
                    <h3 className="font-bold flex items-center gap-2">
                        <i className="fa-solid fa-box"></i> Pick Item
                    </h3>
                    <button onClick={() => setItemPicker({ open: false, search: '' })}
                        className="w-8 h-8 rounded-lg hover:bg-black/10 flex items-center justify-center">
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div className="p-4 overflow-y-auto bg-[var(--background-color)]">
                    <div className="relative mb-3">
                        <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-xs"></i>
                        <input
                            value={itemPicker.search}
                            onChange={e => setItemPicker(p => ({ ...p, search: e.target.value }))}
                            placeholder="Search by name, barcode, SKU..."
                            className="w-full rounded-lg bg-[var(--second-background-color)] pl-9 pr-3 py-2 text-sm outline-none"
                        />
                    </div>

                    {stationaryLoading ? (
                        <div className="p-6 text-center text-sm">
                            <i className="fa-solid fa-spinner fa-spin mr-2"></i>Loading…
                        </div>
                    ) : filteredStationaryForPicker.length === 0 ? (
                        <div className="p-6 text-center text-sm ">No items found.</div>
                    ) : (
                        <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
                            {filteredStationaryForPicker.map(s => {
                                const out = Number(s.quantity) <= 0;
                                const already = form.items.find(i => i.stationary_id === s.id);
                                return (
                                    <button
                                        key={s.id}
                                        type="button"
                                        disabled={out}
                                        onClick={() => addItemToForm(s)}
                                        className={`w-full text-left rounded-xl p-3 flex items-center gap-3
                                            hover:scale-[1.01] active:scale-95 transition
                                            ${out ? 'opacity-50 cursor-not-allowed' : 'bg-[var(--second-background-color)]'}`}
                                    >
                                        {s.image ? (
                                            <img src={buildImageUrl(s.image)} alt=""
                                                className="w-12 h-12 rounded-lg object-cover shrink-0" />
                                        ) : (
                                            <div className="w-12 h-12 rounded-lg bg-[var(--background-color)] flex items-center justify-center shrink-0">
                                                <i className="fa-solid fa-image opacity-50"></i>
                                            </div>
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <div className="font-medium ">
                                                {s.name}
                                                {already && already.quantity > 0 && (
                                                    <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                                                        ×{already.quantity}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-[11px]  ">
                                                {s.barcode} {s.sku && `· ${s.sku}`}
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <div className="text-sm font-bold">${fmtMoney(s.price_per_unit)}</div>
                                            <div className={`text-[11px] ${out ? 'text-red-500' : ''}`}>
                                                Stock: {s.quantity}
                                            </div>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            </ModalShell>

            {/* ============ DETAIL MODAL ============ */}
            <ModalShell
                open={detailModal.open}
                onClose={() => setDetailModal({ open: false, data: null, loading: false })}
                size="lg"
                fitScreen
            >
                {detailModal.loading ? (
                    <div className="p-10 text-center bg-[var(--background-color)] rounded-2xl">
                        <i className="fa-solid fa-spinner fa-spin text-2xl"></i>
                    </div>
                ) : detailModal.data && (
                    <>
                        <div className="relative px-6 pt-6 pb-4 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)] rounded-t-2xl">
                            <button
                                onClick={() => setDetailModal({ open: false, data: null, loading: false })}
                                className="absolute top-4 right-4 w-8 h-8 rounded-lg hover:bg-black/10 flex items-center justify-center">
                                <i className="fa-solid fa-xmark"></i>
                            </button>
                            <div className="flex items-center gap-4">
                                <div>
                                    <h3 className="text-lg font-bold">{detailModal.data.account_name || '(deleted)'}</h3>
                                    <p className="text-sm opacity-80">@{detailModal.data.account_username}</p>
                                    <p className="text-xs opacity-70 mt-0.5">
                                        <i className="fa-solid fa-building mr-1"></i>{detailModal.data.department_name || '—'}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="p-6 space-y-4 bg-[var(--background-color)] overflow-y-auto">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                                <div className="rounded-lg bg-[var(--second-background-color)] p-3">
                                    <p className="text-[10px]">Items</p>
                                    <p className="font-bold">{detailModal.data.total_items}</p>
                                </div>
                                <div className="rounded-lg bg-green-200 p-3">
                                    <p className="text-[10px] text-emerald-700">Total</p>
                                    <p className="font-bold text-emerald-700">${fmtMoney(detailModal.data.total_price)}</p>
                                </div>
                                <div className="rounded-lg bg-[var(--second-background-color)] p-3">
                                    <p className="text-[10px]">Date</p>
                                    <p className="font-bold text-xs">{fmtDate(detailModal.data.created_at)}</p>
                                </div>
                                <div className="rounded-lg bg-[var(--second-background-color)] p-3">
                                    <p className="text-[10px]">Created by</p>
                                    <p className="font-bold text-xs ">{detailModal.data.withdrawn_by_name || '—'}</p>
                                </div>
                            </div>

                            {detailModal.data.notes && (
                                <div>
                                    <p className="text-xs mb-1">Notes</p>
                                    <p className="text-sm">{detailModal.data.notes}</p>
                                </div>
                            )}

                            <div>
                                <p className="text-xs mb-2">Items</p>
                                <div className="rounded-xl border border-[var(--second-background-color)] overflow-hidden">
                                    <table className="w-full text-sm">
                                        <thead className="bg-[var(--second-background-color)]">
                                            <tr>
                                                <th className="text-left px-3 py-2">Item</th>
                                                <th className="text-right px-3 py-2">Price</th>
                                                <th className="text-center px-3 py-2">Qty</th>
                                                <th className="text-right px-3 py-2">Total</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(detailModal.data.items || []).map(it => (
                                                <tr key={it.id} className="border-t border-[var(--second-background-color)]">
                                                    <td className="px-3 py-2">
                                                        <div className="font-medium ">{it.name}</div>
                                                        <div className="text-[11px]  ">
                                                            {it.barcode} {it.sku && `· ${it.sku}`}
                                                        </div>
                                                    </td>
                                                    <td className="text-right px-3 py-2">${fmtMoney(it.price_per_unit)}</td>
                                                    <td className="text-center px-3 py-2">{it.quantity}</td>
                                                    <td className="text-right px-3 py-2 font-medium">
                                                        <span className="text-emerald-600 bg-emerald-100 px-2 py-1 rounded">
                                                            ${fmtMoney(it.total_price)}
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    </>
                )}
            </ModalShell>

            {/* ============ HISTORY MODAL ============ */}
            <History_stationery_withdrawal
                open={historyModal.open}
                withdrawalId={historyModal.id}
                onClose={() => setHistoryModal({ open: false, id: null })}
                ModalShell={ModalShell}
                fmtDate={fmtDate}
                initials={initials}
            />

            {/* ============ CONFIRM DELETE ============ */}
            <ModalShell
                open={confirmModal.open}
                onClose={() => !confirmModal.loading && setConfirmModal({ open: false, id: null, name: '', loading: false })}
                size="sm"
                hideClose
            >
                <div className="p-6 text-center bg-[var(--background-color)] rounded-2xl">
                    <div className="mx-auto w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mb-4">
                        <i className="fa-solid fa-triangle-exclamation text-red-500 text-2xl"></i>
                    </div>
                    <h3 className="text-lg font-bold">Delete Withdrawal?</h3>
                    <p className="text-sm mt-2">
                        Delete the withdrawal for <span className="font-bold">{confirmModal.name}</span>?
                        The stock will be restored. This cannot be undone.
                    </p>
                    <div className="flex gap-2 mt-6">
                        <button
                            onClick={() => setConfirmModal({ open: false, id: null, name: '', loading: false })}
                            disabled={confirmModal.loading}
                            className="flex-1 py-2.5 hover:bg-[var(--second-background-color)] rounded-lg cursor-pointer text-sm transition">
                            Cancel
                        </button>
                        <button
                            onClick={doDelete}
                            disabled={confirmModal.loading}
                            className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg cursor-pointer
                         font-medium text-sm disabled:opacity-50 flex items-center justify-center gap-2 transition">
                            {confirmModal.loading && <i className="fa-solid fa-spinner fa-spin"></i>}
                            Delete
                        </button>
                    </div>
                </div>
            </ModalShell>

            {/* ============ ALERT ============ */}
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
                            alertModal.type === 'error' ? 'fa-circle-xmark text-red-500' :
                                'fa-circle-info text-blue-500'}`}></i>
                    </div>
                    <h3 className="text-lg font-bold">{alertModal.title}</h3>
                    <p className="text-sm mt-2 break-words">{alertModal.message}</p>
                    <button
                        onClick={() => setAlertModal({ ...alertModal, open: false })}
                        className="mt-6 w-full py-2.5 bg-[var(--second-background-color)] rounded-lg
                       font-medium text-sm transition hover:scale-[1.02] active:scale-95">
                        OK
                    </button>
                </div>
            </ModalShell>

            <style>{`
        @keyframes fadeInCard {
          from { opacity: 0; transform: translateY(10px) scale(0.98); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes popIn {
          0%   { transform: scale(0.6); opacity: 0; }
          60%  { transform: scale(1.1); opacity: 1; }
          100% { transform: scale(1); }
        }
        @keyframes modalEnter {
          from { opacity: 0; transform: scale(0.95) translateY(10px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes overlayFade { from { opacity: 0; } to { opacity: 1; } }
      `}</style>
        </div>
    );
}

// ================= Reusable =================
function Field({ label, children, error, className = '' }) {
    return (
        <div className={className}>
            <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
            {children}
            {error && <p className="text-xs text-red-500 mt-1 animate-[popIn_200ms_ease-out]">{error}</p>}
        </div>
    );
}

function ModalShell({ open, onClose, children, size = 'md', hideClose = false, fitScreen = false }) {
    useEffect(() => {
        if (!open) return;
        const onKey = (e) => { if (e.key === 'Escape' && onClose) onClose(); };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [open, onClose]);

    if (!open) return null;

    const sizeClass = {
        sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl', xl: 'max-w-4xl',
    }[size] || 'max-w-lg';

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
            style={{ animation: 'overlayFade 200ms ease-out' }}>
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                onClick={() => !hideClose && onClose?.()} />
            <div className={`relative bg-white rounded-2xl shadow-2xl w-full ${sizeClass}
                       flex flex-col overflow-hidden
                       ${fitScreen ? 'max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)]' : 'max-h-[90vh]'}`}
                style={{ animation: 'modalEnter 300ms cubic-bezier(0.34, 1.56, 0.64, 1)' }}>
                {children}
            </div>
        </div>
    );
}

const input = (err) =>
    `w-full px-3 py-2.5 rounded-lg border ${err ? 'border-red-400 ring-2 ring-red-100' : 'border-none'}
   bg-[var(--second-background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--second-background-color)] focus:border-transparent
   text-sm transition`;