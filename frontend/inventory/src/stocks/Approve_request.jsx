import React, { useCallback, useEffect, useMemo, useState } from 'react';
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

const approveApi = {
    list: (params = {}) => {
        const q = new URLSearchParams(
            Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null))
        ).toString();
        return request(`/api/item-requests${q ? `?${q}` : ''}`);
    },
    getOne: (id) => request(`/api/item-requests/${id}`),
    markRequestNotificationsRead: (id) =>
        request(`/api/notifications/item-requests/request/${id}/read`, { method: 'PATCH' }),
    approve: (id, payload) => request(`/api/item-requests/${id}/approve`, { method: 'POST', body: JSON.stringify(payload) }),
    reject: (id, payload) => request(`/api/item-requests/${id}/reject`, { method: 'POST', body: JSON.stringify(payload) }),
};

const IMG_BASE = API_BASE_URL;
const buildImageUrl = (p) => {
    if (!p) return null;
    const s = String(p).replace(/\\/g, '/');
    return `${IMG_BASE}${s.startsWith('/') ? s : `/${s}`}`;
};

export default function Approve_request({ initialRequestId, initialRequestNonce }) {
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(9);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [statusFilter, setStatusFilter] = useState('pending');

    const [detailModal, setDetailModal] = useState({ open: false, data: null });
    const [historyModal, setHistoryModal] = useState({ open: false, id: null, code: '' });
    const [alertModal, setAlertModal] = useState({ open: false, type: 'success', title: '', message: '' });

    const [approveModal, setApproveModal] = useState({ open: false, id: null, code: '', loading: false, insertCustom: true });
    const [rejectModal, setRejectModal] = useState({ open: false, id: null, code: '', loading: false, reason: '' });

    const showAlert = useCallback((type, title, message) => {
        setAlertModal({ open: true, type, title, message });
    }, []);

    useEffect(() => {
        const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 350);
        return () => clearTimeout(t);
    }, [search]);

    const fetchRequests = useCallback(async () => {
        setLoading(true);
        try {
            const res = await approveApi.list({ page, limit, search: debouncedSearch, status: statusFilter });
            setRequests(res.data || []);
            setTotal(res.pagination?.total || 0);
            setTotalPages(res.pagination?.totalPages || 1);
        } catch (e) {
            showAlert('error', 'Failed to load', e.message);
        } finally { setLoading(false); }
    }, [page, limit, debouncedSearch, statusFilter, showAlert]);

    useEffect(() => { fetchRequests(); }, [fetchRequests]);

    const showDetails = useCallback(async (r) => {
        try {
            const d = await approveApi.getOne(r.id);
            setDetailModal({ open: true, data: d.data });
            try {
                await approveApi.markRequestNotificationsRead(r.id);
                setRequests(current => current.map(request =>
                    String(request.id) === String(r.id)
                        ? { ...request, has_unread_notification: 0 }
                        : request
                ));
                window.dispatchEvent(new Event('request-notifications-updated'));
            } catch (notificationError) {
                console.error('[approve-request/mark-notifications-read]', notificationError);
            }
        } catch (e) { showAlert('error', 'Failed', e.message); }
    }, [showAlert]);

    useEffect(() => {
        if (initialRequestId == null) return;
        showDetails({ id: initialRequestId });
    }, [initialRequestId, initialRequestNonce, showDetails]);

    const showHistory = (r) =>
        setHistoryModal({ open: true, id: r.id, code: r.request_code });

    const askApprove = (r) =>
        setApproveModal({ open: true, id: r.id, code: r.request_code, loading: false, insertCustom: true });

    const doApprove = async () => {
        setApproveModal(m => ({ ...m, loading: true }));
        try {
            await approveApi.approve(approveModal.id, {
                insertCustom: approveModal.insertCustom,
                note: '',
            });
            window.dispatchEvent(new Event('request-notifications-updated'));
            window.dispatchEvent(new Event('stock-alerts-updated'));
            setApproveModal({ open: false, id: null, code: '', loading: false, insertCustom: true });
            showAlert('success', 'Approved', 'Request approved and stock updated.');
            fetchRequests();
        } catch (e) {
            setApproveModal(m => ({ ...m, loading: false }));
            showAlert('error', 'Failed', e.message);
        }
    };

    const askReject = (r) =>
        setRejectModal({ open: true, id: r.id, code: r.request_code, loading: false, reason: '' });

    const doReject = async () => {
        setRejectModal(m => ({ ...m, loading: true }));
        try {
            await approveApi.reject(rejectModal.id, { reason: rejectModal.reason.trim() });
            window.dispatchEvent(new Event('request-notifications-updated'));
            setRejectModal({ open: false, id: null, code: '', loading: false, reason: '' });
            showAlert('success', 'Rejected', 'Request rejected.');
            fetchRequests();
        } catch (e) {
            setRejectModal(m => ({ ...m, loading: false }));
            showAlert('error', 'Failed', e.message);
        }
    };

    const fmtMoney = (v) => { const n = Number(v); return isNaN(n) ? '—' : n.toFixed(2); };
    const fmtDate = (v) => { if (!v) return '—'; const d = new Date(v); return isNaN(d) ? String(v) : d.toLocaleString(); };
    const initials = (n) => (n || '?').trim().charAt(0).toUpperCase();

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
                            <i className="fa-solid fa-clipboard-check"></i>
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
                    </div>
                </div>

                {/* List */}
                {loading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {Array.from({ length: 6 }).map((_, i) => (
                            <div key={i} className="bg-[var(--background-color)] rounded-2xl p-5 shadow-sm animate-pulse h-56" />
                        ))}
                    </div>
                ) : requests.length === 0 ? (
                    <div className="bg-[var(--background-color)] rounded-2xl p-16 text-center shadow-sm">
                        <i className="fa-solid fa-inbox text-5xl mb-4 block opacity-50"></i>
                        <p className="font-medium text-lg">No requests found</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {requests.map((r, idx) => (
                            <div
                                key={r.id}
                                className="relative bg-[var(--background-color)] rounded-2xl shadow-sm hover:shadow-xl transition-all duration-300 hover:-translate-y-1 p-5"
                                style={{ animation: `fadeInCard 400ms ease-out ${idx * 40}ms both` }}
                            >
                                {/* requester profile */}
                                <div className="flex items-start gap-3 mb-3">
                                    {r.requested_by_image
                                        ? <img src={buildImageUrl(r.requested_by_image)} alt="" className="w-12 h-12 rounded-full object-cover border-2 border-white shadow shrink-0" />
                                        : <div className="w-12 h-12 rounded-full bg-[var(--second-background-color)] flex items-center justify-center font-bold shrink-0">
                                            {initials(r.requested_by_name)}
                                        </div>
                                    }
                                    <div className="min-w-0 flex-1">
                                        <h3 className="font-bold">{r.requested_by_name || r.requested_by_username || '—'}</h3>
                                        <p className="text-xs">
                                            {r.requested_by_role || ''} {r.requested_by_department ? `· ${r.requested_by_department}` : ''}
                                        </p>
                                        <p className="text-[11px] mt-0.5">{r.request_code}</p>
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
                                        <i className="fa-solid fa-boxes-stacked w-4"></i>
                                        <span>{r.total_items} item(s)</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <i className="fa-solid fa-calendar w-4"></i>
                                        <span className="text-xs">{fmtDate(r.created_at)}</span>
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
                                    {r.status === 'pending' && (
                                        <>
                                            <button onClick={() => askApprove(r)}
                                                className="w-9 h-9 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-600
                                   inline-flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
                                                title="Approve">
                                                <i className="fa-solid fa-check text-sm"></i>
                                            </button>
                                            <button onClick={() => askReject(r)}
                                                className="w-9 h-9 rounded-lg bg-red-50 hover:bg-red-100 text-red-600
                                   inline-flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
                                                title="Reject">
                                                <i className="fa-solid fa-xmark text-sm"></i>
                                            </button>
                                        </>
                                    )}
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
                                className="w-8 h-8 rounded-lg border border-gray-200 bg-[var(--background-color)] hover:bg-[var(--second-background-color)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition">
                                <i className="fa-solid fa-chevron-left text-xs"></i>
                            </button>
                            {pageNumbers.map(n => (
                                <button key={n} onClick={() => setPage(n)}
                                    className={`w-8 h-8 rounded-lg text-xs transition ${n === page ? 'bg-[var(--second-background-color)] shadow-lg' : 'border border-gray-200 bg-[var(--background-color)] hover:bg-[var(--second-background-color)]'}`}>
                                    {n}
                                </button>
                            ))}
                            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
                                className="w-8 h-8 rounded-lg border border-gray-200 bg-[var(--background-color)] hover:bg-[var(--second-background-color)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition">
                                <i className="fa-solid fa-chevron-right text-xs"></i>
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* ============ DETAIL MODAL ============ */}
            {detailModal.open && detailModal.data && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
                    <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setDetailModal({ open: false, data: null })} />
                    <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
                        style={{ animation: 'modalEnter 300ms cubic-bezier(0.34, 1.56, 0.64, 1)' }}>
                        <div className="relative px-6 pt-6 pb-4 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)] rounded-t-2xl">
                            <button onClick={() => setDetailModal({ open: false, data: null })}
                                className="absolute top-4 right-4 w-8 h-8 rounded-lg text-white/80 hover:text-white hover:bg-white/20 transition flex items-center justify-center">
                                <i className="fa-solid fa-xmark"></i>
                            </button>
                            <div className="flex items-center gap-3">
                                {detailModal.data.requested_by_image
                                    ? <img src={buildImageUrl(detailModal.data.requested_by_image)} alt="" className="w-14 h-14 rounded-full object-cover shadow-lg" />
                                    : <div className="w-14 h-14 rounded-full bg-white/20 border-2 border-white/60 flex items-center justify-center text-xl font-bold">
                                        {initials(detailModal.data.requested_by_name)}
                                    </div>
                                }
                                <div>
                                    <h3 className="text-lg font-bold">{detailModal.data.requested_by_name || detailModal.data.requested_by_username}</h3>
                                    <p className="text-xs">{detailModal.data.requested_by_role || ''} {detailModal.data.requested_by_department ? `· ${detailModal.data.requested_by_department}` : ''}</p>
                                    <p className="text-xs mt-1">{detailModal.data.request_code} · {fmtDate(detailModal.data.created_at)}</p>
                                </div>
                            </div>
                            <span className={`inline-block mt-3 text-xs px-2 py-0.5 rounded-full capitalize ${statusBadge(detailModal.data.status)}`}>
                                {detailModal.data.status}
                            </span>
                        </div>
                        <div className="p-6 bg-[var(--background-color)] space-y-4">
                            <div>
                                <p className="text-xs mb-2">Requested Items</p>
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

            {/* ============ APPROVE CONFIRM ============ */}
            {approveModal.open && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
                    <div className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                        onClick={() => !approveModal.loading && setApproveModal({ ...approveModal, open: false })} />
                    <div className="relative bg-[var(--background-color)] rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center"
                        style={{ animation: 'modalEnter 300ms cubic-bezier(0.34, 1.56, 0.64, 1)' }}>
                        <div className="mx-auto w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mb-4">
                            <i className="fa-solid fa-circle-check text-emerald-500 text-2xl"></i>
                        </div>
                        <h3 className="text-lg font-bold">Approve Request?</h3>
                        <p className="text-sm mt-2">
                            Approve <span className="font-bold">{approveModal.code}</span>?
                        </p>
                        <div className="flex gap-2 mt-6">
                            <button onClick={() => setApproveModal({ ...approveModal, open: false })}
                                disabled={approveModal.loading}
                                className="flex-1 py-2.5 hover:bg-[var(--second-background-color)] rounded-lg cursor-pointer text-sm transition hover:scale-105 active:scale-95">
                                Cancel
                            </button>
                            <button onClick={doApprove} disabled={approveModal.loading}
                                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer font-medium text-sm disabled:opacity-50 flex items-center justify-center gap-2 transition hover:scale-105 active:scale-95">
                                {approveModal.loading && <i className="fa-solid fa-spinner fa-spin"></i>}
                                Approve
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ============ REJECT CONFIRM ============ */}
            {rejectModal.open && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
                    <div className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                        onClick={() => !rejectModal.loading && setRejectModal({ ...rejectModal, open: false })} />
                    <div className="relative bg-[var(--background-color)] rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center"
                        style={{ animation: 'modalEnter 300ms cubic-bezier(0.34, 1.56, 0.64, 1)' }}>
                        <div className="mx-auto w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mb-4">
                            <i className="fa-solid fa-triangle-exclamation text-red-500 text-2xl"></i>
                        </div>
                        <h3 className="text-lg font-bold">Reject Request?</h3>
                        <p className="text-sm mt-2">Reject <span className="font-bold">{rejectModal.code}</span>?</p>
                        <textarea rows={2} value={rejectModal.reason}
                            onChange={e => setRejectModal(m => ({ ...m, reason: e.target.value }))}
                            className="w-full mt-3 px-3 py-2 rounded-lg bg-[var(--second-background-color)] text-sm focus:outline-none"
                            placeholder="Reason (optional)" />
                        <div className="flex gap-2 mt-4">
                            <button onClick={() => setRejectModal({ ...rejectModal, open: false })}
                                disabled={rejectModal.loading}
                                className="flex-1 py-2.5 hover:bg-[var(--second-background-color)] rounded-lg cursor-pointer text-sm transition hover:scale-105 active:scale-95">
                                Cancel
                            </button>
                            <button onClick={doReject} disabled={rejectModal.loading}
                                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg cursor-pointer font-medium text-sm disabled:opacity-50 flex items-center justify-center gap-2 transition hover:scale-105 active:scale-95">
                                {rejectModal.loading && <i className="fa-solid fa-spinner fa-spin"></i>}
                                Reject
                            </button>
                        </div>
                    </div>
                </div>
            )}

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
        @keyframes overlayFade { from { opacity: 0; } to { opacity: 1; } }
      `}</style>
        </div>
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