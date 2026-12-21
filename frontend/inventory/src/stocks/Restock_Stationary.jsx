import React, { useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE_URL } from '../config/api';
import History_restock_stationary from './History_restock_stationary';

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

const restockApi = {
    list: (params = {}) => {
        const q = new URLSearchParams(
            Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null))
        ).toString();
        return request(`/api/restock${q ? `?${q}` : ''}`);
    },
    restock: (id, payload) => request(`/api/restock/${id}`, {
        method: 'POST', body: JSON.stringify(payload),
    }),
};

export function buildImageUrl(path) {
    if (!path) return null;
    const p = String(path).replace(/\\/g, '/');
    return `${API_BASE}${p.startsWith('/') ? p : `/${p}`}`;
}

const initials = (n) => (n || '?').trim().charAt(0).toUpperCase();
const fmtMoney = (v) => { const n = Number(v); return isNaN(n) ? '—' : n.toFixed(2); };
const fmtDate = (v) => {
    if (!v) return '—';
    const d = new Date(v);
    return isNaN(d) ? String(v) : d.toLocaleString();
};

export default function Restock_stationary({ initialItemId = null, onNavigate }) {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [scope, setScope] = useState('low');
    const [page, setPage] = useState(1);
    const [limit] = useState(12);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [summary, setSummary] = useState({ low: 0, out: 0, alert: 0 });

    const [modal, setModal] = useState({ open: false, item: null });
    const [highlightedItemId, setHighlightedItemId] = useState(null);
    const handledInitialItemId = useRef(null);
    const [qty, setQty] = useState('');
    const [unitCost, setUnitCost] = useState('');
    const [note, setNote] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [errors, setErrors] = useState({});

    const [histModal, setHistModal] = useState({ open: false, item: null });

    const [alertModal, setAlertModal] = useState({ open: false, type: 'success', title: '', message: '' });
    const showAlert = (type, title, message) =>
        setAlertModal({ open: true, type, title, message });

    useEffect(() => {
        const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 350);
        return () => clearTimeout(t);
    }, [search]);

    useEffect(() => { fetchItems(); }, [page, debouncedSearch, scope]);
    useEffect(() => {
        const handleStockUpdate = () => fetchItems();
        window.addEventListener('stock-alerts-updated', handleStockUpdate);
        return () => window.removeEventListener('stock-alerts-updated', handleStockUpdate);
    }, []);

    useEffect(() => {
        if (!initialItemId || loading || String(handledInitialItemId.current) === String(initialItemId)) return;
        const found = items.find(i => String(i.id) === String(initialItemId));
        if (found) {
            handledInitialItemId.current = initialItemId;
            setHighlightedItemId(found.id);
        }
    }, [initialItemId, items, loading]);

    const fetchItems = async () => {
        setLoading(true);
        try {
            const res = await restockApi.list({ page, limit, search: debouncedSearch, scope });
            setItems(res.data || []);
            setTotal(res.pagination?.total || 0);
            setTotalPages(res.pagination?.totalPages || 1);
            if (res.summary) setSummary(res.summary);
        } catch (e) {
            showAlert('error', 'Failed to load', e.message);
        } finally {
            setLoading(false);
        }
    };

    const openRestock = (item) => {
        setModal({ open: true, item });
        setQty('');
        setUnitCost(String(item.price_per_unit ?? ''));
        setNote('');
        setErrors({});
    };

    const closeRestock = () => {
        if (submitting) return;
        setModal({ open: false, item: null });
    };

    const validate = () => {
        const e = {};
        const n = parseInt(qty, 10);
        if (qty === '' || isNaN(n) || n <= 0) e.qty = 'Enter a quantity';
        if (unitCost !== '' && (isNaN(Number(unitCost)) || Number(unitCost) < 0)) {
            e.cost = 'Must be ≥ 0';
        }
        setErrors(e);
        return !Object.keys(e).length;
    };

    const submitRestock = async (e) => {
        e.preventDefault();
        if (!validate() || !modal.item) return;
        setSubmitting(true);
        try {
            const payload = {
                quantity_added: parseInt(qty, 10),
                note: note.trim() || undefined,
            };
            if (unitCost !== '') payload.unit_cost = Number(unitCost);

            const res = await restockApi.restock(modal.item.id, payload);
            setModal({ open: false, item: null });
            showAlert('success', 'Restocked', res.message || 'Stock updated.');
            window.dispatchEvent(new Event('stock-alerts-updated'));
            fetchItems();
        } catch (err) {
            showAlert('error', 'Failed', err.message);
        } finally {
            setSubmitting(false);
        }
    };

    const openHistory = (item) => setHistModal({ open: true, item });
    const closeHistory = () => setHistModal({ open: false, item: null });

    const previewAfter = useMemo(() => {
        if (!modal.item) return 0;
        const n = parseInt(qty, 10);
        return (Number(modal.item.quantity) || 0) + (isNaN(n) ? 0 : n);
    }, [qty, modal.item]);

    const previewAddedValue = useMemo(() => {
        if (!modal.item) return null;
        const n = parseInt(qty, 10);
        const price = unitCost === '' ? Number(modal.item.price_per_unit) : Number(unitCost);
        if (isNaN(n) || isNaN(price)) return null;
        return +(n * price).toFixed(2);
    }, [qty, unitCost, modal.item]);

    const pageNumbers = useMemo(() => {
        const arr = []; const max = 5;
        let start = Math.max(1, page - Math.floor(max / 2));
        let end = Math.min(totalPages, start + max - 1);
        start = Math.max(1, end - max + 1);
        for (let i = start; i <= end; i++) arr.push(i);
        return arr;
    }, [page, totalPages]);

    return (
        <div className="min-h-screen rounded-xl p-4 md:p-8 text-[var(--text-color)]
                    bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)]">
            <div className="max-w-7xl mx-auto">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
                    <div className="flex items-center gap-3">
                        <span className="p-3 rounded-xl bg-[var(--background-color)] flex items-center justify-center shadow-lg">
                            <i className="fa-solid fa-boxes-stacked"></i>
                        </span>
                        <div>
                            <h1 className="font-bold text-lg">Restock Stationary</h1>
                            <div className="flex items-center gap-2 mt-1 text-xs">
                                <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-600 font-semibold">
                                    <i className="fa-solid fa-triangle-exclamation mr-1"></i>
                                    {summary.alert} alert
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold">
                                    {summary.low} low
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-gray-200 text-gray-700 font-semibold">
                                    {summary.out} out
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="relative">
                            <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2"></i>
                            <input
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder="Search name, SKU or barcode..."
                                className="pl-10 pr-4 py-2.5 rounded-xl border border-[var(--background-color)]
                           bg-[var(--background-color)] w-full sm:w-72 transition focus:outline-none
                           focus:ring-2 focus:ring-[var(--background-color)]"
                            />
                        </div>
                        <select
                            value={scope}
                            onChange={(e) => { setScope(e.target.value); setPage(1); }}
                            className="px-4 py-2.5 rounded-xl bg-[var(--background-color)] font-medium cursor-pointer
                         focus:outline-none shadow-lg"
                        >
                            <option value="low">Low & Out of Stock</option>
                            <option value="out">Out of Stock only</option>
                            <option value="all">All Items</option>
                        </select>
                    </div>
                </div>

                {/* Cards */}
                {loading ? (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
                        {Array.from({ length: 6 }).map((_, i) => (
                            <div key={i} className="bg-[var(--background-color)] rounded-2xl p-5 shadow-sm animate-pulse">
                                <div className="flex items-center gap-3 mb-4">
                                    <div className="w-16 h-16 rounded-xl bg-[var(--second-background-color)]" />
                                    <div className="flex-1">
                                        <div className="h-4 bg-[var(--second-background-color)] rounded w-3/4 mb-2" />
                                        <div className="h-3 bg-[var(--second-background-color)] rounded w-1/2" />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : items.length === 0 ? (
                    <div className="bg-[var(--background-color)] rounded-2xl p-16 text-center shadow-sm">
                        <i className="fa-solid fa-inbox text-5xl mb-4 block "></i>
                        <p className="font-medium text-lg">
                            {scope === 'low' ? 'No low-stock items' : 'No items found'}
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
                        {items.map((s, idx) => {
                            const isOut = !!s.is_out;
                            const isLow = !!s.is_low;
                            return (
                                <div
                                    key={s.id}
                                    className={`group relative bg-[var(--background-color)] rounded-2xl shadow-sm
                             hover:shadow-xl transition-all duration-300 hover:-translate-y-1 overflow-hidden
                             ${String(highlightedItemId) === String(s.id) ? 'ring-5 ring-red-500' : ''}`}
                                    style={{ animation: `fadeInCard 400ms ease-out ${idx * 40}ms both` }}
                                >
                                    {(isLow || isOut) && (
                                        <span
                                            className={`absolute top-3 right-3 w-3 h-3 rounded-full
                                 ${isOut ? 'bg-red-600 animate-ping-slow' : 'bg-red-500'}
                                 shadow-md ring-2 ring-white`}
                                            title={isOut ? 'Out of stock' : 'Low stock'}
                                        />
                                    )}

                                    <div className="p-5">
                                        <div className="flex items-center gap-3 mb-3">
                                            <Thumb image={s.image} name={s.name} />
                                            <div className="min-w-0 flex-1">
                                                <h3 className="font-bold truncate">{s.name}</h3>
                                                <p className="text-[11px] truncate">
                                                    <i className="fa-solid fa-barcode mr-1"></i>{s.barcode}
                                                </p>
                                                {s.sku && <p className="text-[11px]">SKU: {s.sku}</p>}
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-3 gap-1.5 mb-3 text-[11px]">
                                            <div className="rounded-lg bg-[var(--second-background-color)] px-2 py-1.5">
                                                <p className="text-[9px]">Price/unit</p>
                                                <p className="font-bold">${fmtMoney(s.price_per_unit)}</p>
                                            </div>
                                            <div className={`rounded-lg px-2 py-1.5
                        ${isOut ? 'bg-red-100 text-red-700'
                                                    : isLow ? 'bg-amber-100 text-amber-700'
                                                        : 'bg-[var(--second-background-color)]'}`}>
                                                <p className="text-[9px]">Stock</p>
                                                <p className="font-bold">{s.quantity}{s.unit ? ` ${s.unit}` : ''}</p>
                                            </div>
                                            <div className="rounded-lg bg-[var(--second-background-color)] px-2 py-1.5">
                                                <p className="text-[9px]">Threshold</p>
                                                <p className="font-bold">{s.low_stock_threshold ?? 5}</p>
                                            </div>
                                        </div>

                                        {(isLow || isOut) && (
                                            <div className={`text-[11px] mb-3 px-2 py-1.5 rounded-lg font-semibold
                        ${isOut ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>
                                                <i className={`fa-solid ${isOut ? 'fa-circle-xmark' : 'fa-triangle-exclamation'} mr-1`}></i>
                                                {isOut ? 'Out of stock — restock now!' : 'Low stock — restock soon'}
                                            </div>
                                        )}

                                        <div className="flex items-center gap-1.5 pt-3 border-t border-[var(--text-color)]/10">
                                            <button
                                                onClick={() => openRestock(s)}
                                                className="flex-1 h-9 rounded-lg bg-[var(--second-background-color)]
                                   text-xs inline-flex items-center justify-center gap-1.5
                                   hover:scale-105 cursor-pointer transition active:scale-95 shadow-sm">
                                                <i className="fa-solid fa-plus"></i> Restock
                                            </button>
                                            <button
                                                onClick={() => openHistory(s)}
                                                className="w-9 h-9 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-600
                                   inline-flex items-center justify-center transition cursor-pointer
                                   hover:scale-110 active:scale-95"
                                                title="Restock history">
                                                <i className="fa-solid fa-clock-rotate-left text-sm"></i>
                                            </button>
                                        </div>

                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* Pagination */}
                {!loading && items.length > 0 && (
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-6 px-4
                          bg-[var(--background-color)] py-3 rounded-xl shadow-sm">
                        <div className="text-xs">
                            Showing <span>{(page - 1) * limit + 1}</span>–<span>{Math.min(page * limit, total)}</span> of <span>{total}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}
                                className="w-8 h-8 rounded-lg border border-gray-200 bg-[var(--background-color)]
                           hover:bg-[var(--second-background-color)] disabled:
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
                           hover:bg-[var(--second-background-color)] disabled:
                           flex items-center justify-center transition">
                                <i className="fa-solid fa-chevron-right text-xs"></i>
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* RESTOCK MODAL */}
            <Modal open={modal.open} onClose={closeRestock} size="md">
                {modal.item && (
                    <>
                        <div className="flex items-center justify-between px-5 sm:px-6 py-3 shrink-0
                            bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)]">
                            <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
                                <span className="w-8 h-8 rounded-lg bg-[var(--background-color)] flex items-center justify-center">
                                    <i className="fa-solid fa-plus"></i>
                                </span>
                                Restock Item
                            </h2>
                            <button onClick={closeRestock}
                                className="w-8 h-8 rounded-lg hover:bg-[var(--background-color)] flex items-center justify-center transition">
                                <i className="fa-solid fa-xmark"></i>
                            </button>
                        </div>

                        <form onSubmit={submitRestock} className="flex flex-col flex-1 min-h-0
                                                       bg-[var(--background-color)] rounded-b-2xl">
                            <div className="overflow-y-auto px-5 sm:px-6 py-4 flex-1">
                                <div className="flex items-center gap-3 mb-4 p-3 rounded-xl bg-[var(--second-background-color)]">
                                    <Thumb image={modal.item.image} name={modal.item.name} size="w-12 h-12" />
                                    <div className="min-w-0 flex-1">
                                        <p className="font-bold truncate">{modal.item.name}</p>
                                        <p className="text-[11px]">
                                            <i className="fa-solid fa-barcode mr-1"></i>{modal.item.barcode}
                                        </p>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-[10px]">Current</p>
                                        <p className="font-bold text-lg">
                                            {modal.item.quantity}{modal.item.unit ? ` ${modal.item.unit}` : ''}
                                        </p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium mb-1">
                                            Quantity to add{modal.item.unit ? ` (${modal.item.unit})` : ''} <span className="text-red-500">*</span>
                                        </label>
                                        <input
                                            type="number" min="1" value={qty}
                                            onChange={e => setQty(e.target.value)}
                                            className={`w-full px-3 py-2.5 rounded-lg bg-[var(--second-background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--second-background-color)]
                                                focus:border-transparent text-sm transition
                        ${errors.qty ? 'border-red-400 ring-2 ring-red-100' : 'border-none'}`}
                                            placeholder="e.g. 50"
                                            autoFocus
                                        />
                                        {errors.qty && <p className="text-xs text-red-500 mt-1">{errors.qty}</p>}
                                        <div className="flex gap-1.5 mt-2">
                                            {[10, 25, 50, 100].map(n => (
                                                <button key={n} type="button"
                                                    onClick={() => setQty(String((parseInt(qty, 10) || 0) + n))}
                                                    className="px-2 py-1 text-[11px] rounded-lg bg-[var(--second-background-color)]
                                     hover:scale-105 transition font-semibold">
                                                    +{n}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-1">Price/unit (optional)</label>
                                        <input
                                            type="number" step="0.01" min="0" value={unitCost}
                                            onChange={e => setUnitCost(e.target.value)}
                                            className={`w-full px-3 py-2.5 rounded-lg bg-[var(--second-background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--second-background-color)]
   focus:border-transparent text-sm transition
                        ${errors.cost ? 'border-red-400 ring-2 ring-red-100' : 'border-none'}`}
                                            placeholder="0.00"
                                        />
                                        {errors.cost && <p className="text-xs text-red-500 mt-1">{errors.cost}</p>}
                                    </div>

                                    <div className="sm:col-span-2">
                                        <label className="block text-sm font-medium mb-1">Note (optional)</label>
                                        <textarea rows="2" value={note}
                                            onChange={e => setNote(e.target.value)}
                                            className="w-full px-3 py-2.5 rounded-lg  bg-[var(--second-background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--second-background-color)]
   focus:border-transparent text-sm transition
                                 focus:ring-2 transition text-sm"
                                            placeholder="e.g. All office..." />
                                    </div>

                                    <div className="sm:col-span-2">
                                        <div className="rounded-xl bg-[var(--second-background-color)] p-4
                                    flex items-center justify-between gap-4">
                                            <div>
                                                <p className="text-xs">
                                                    <i className="fa-solid fa-calculator mr-1"></i>After restock
                                                </p>
                                                <p className="text-[11px] mt-1">
                                                    {modal.item.quantity} + {parseInt(qty, 10) || 0} ={' '}
                                                    <span className="font-bold">{previewAfter}{modal.item.unit ? ` ${modal.item.unit}` : ''}</span> in stock
                                                    {previewAddedValue !== null && (
                                                        <> · added value <span className="font-bold">${fmtMoney(previewAddedValue)}</span></>
                                                    )}
                                                </p>
                                            </div>
                                            <p className="text-2xl font-bold text-emerald-600 bg-green-200 px-3 py-1.5 rounded-xl">
                                                {previewAfter}{modal.item.unit ? ` ${modal.item.unit}` : ''}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 px-5 sm:px-6 py-3
                              bg-[var(--background-color)] shrink-0">
                                <button type="button" onClick={closeRestock}
                                    className="px-4 py-2 rounded-lg hover:bg-[var(--second-background-color)]
                             cursor-pointer font-medium transition hover:scale-105 active:scale-95">
                                    Cancel
                                </button>
                                <button type="submit" disabled={submitting}
                                    className="px-4 py-2 rounded-lg bg-[var(--second-background-color)]
                             font-semibold disabled:opacity-50 flex items-center gap-2 cursor-pointer
                             shadow-lg transition hover:scale-105 active:scale-95">
                                    {submitting && <i className="fa-solid fa-spinner fa-spin"></i>}
                                    <i className="fa-solid fa-check"></i> Confirm Restock
                                </button>
                            </div>
                        </form>
                    </>
                )}
            </Modal>

            {/* HISTORY MODAL */}
            <History_restock_stationary
                open={histModal.open}
                stationaryId={histModal.item?.id}
                stationaryName={histModal.item?.name}
                onClose={closeHistory}
                ModalShell={Modal}
                fmtDate={fmtDate}
                initials={initials}
            />

            {/* ALERT */}
            <Modal open={alertModal.open} onClose={() => setAlertModal(a => ({ ...a, open: false }))} size="sm">
                <div className="p-6 text-center bg-[var(--background-color)] rounded-2xl">
                    <div className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-4
            ${alertModal.type === 'success' ? 'bg-emerald-100' : 'bg-red-100'}`}>
                        <i className={`fa-solid text-2xl
              ${alertModal.type === 'success' ? 'fa-circle-check text-emerald-500'
                                : 'fa-circle-xmark text-red-500'}`}></i>
                    </div>
                    <h3 className="text-lg font-bold">{alertModal.title}</h3>
                    <p className="text-sm mt-2 break-words">{alertModal.message}</p>
                    <button onClick={() => setAlertModal(a => ({ ...a, open: false }))}
                        className="mt-6 w-full py-2.5 bg-[var(--second-background-color)] rounded-lg
                       font-medium text-sm transition hover:scale-105 active:scale-95 cursor-pointer">
                        OK
                    </button>
                </div>
            </Modal>

            <style>{`
        @keyframes fadeInCard {
          from { opacity: 0; transform: translateY(10px) scale(0.98); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes pingSlow {
          0%   { box-shadow: 0 0 0 0 rgba(220,38,38,.6); }
          70%  { box-shadow: 0 0 0 8px rgba(220,38,38,0); }
          100% { box-shadow: 0 0 0 0 rgba(220,38,38,0); }
        }
        .animate-ping-slow { animation: pingSlow 1.5s infinite; }
      `}</style>
        </div>
    );
}

// ===== Helpers =====
function Thumb({ image, name, size }) {
    const [failed, setFailed] = useState(false);
    const url = buildImageUrl(image);
    const s = size || 'w-16 h-16';
    if (url && !failed) {
        return (
            <div className={`${s} rounded-xl overflow-hidden bg-[var(--second-background-color)] shrink-0`}>
                <img src={url} alt={name} className="w-full h-full object-cover" onError={() => setFailed(true)} />
            </div>
        );
    }
    return (
        <div className={`${s} rounded-xl bg-[var(--second-background-color)]
                     flex items-center justify-center text-lg font-bold shrink-0`}>
            {initials(name)}
        </div>
    );
}

function Modal({ open, onClose, children, size = 'md', fitScreen = false }) {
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
    const sizeClass = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl' }[size] || 'max-w-lg';
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
            <div className={`relative bg-white rounded-2xl shadow-2xl w-full ${sizeClass}
                       flex flex-col overflow-hidden
                       ${fitScreen ? 'max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)]'
                    : 'max-h-[90vh]'}`}>
                {children}
            </div>
        </div>
    );
}