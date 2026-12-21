import React, { useEffect, useState } from 'react';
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

export default function History_stationery_withdrawal({
    open, withdrawalId, onClose, ModalShell, fmtDate, initials,
}) {
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!open || !withdrawalId) return;
        let cancel = false;
        (async () => {
            setLoading(true); setError('');
            try {
                const res = await request(`/api/withdrawals/${withdrawalId}/history`);
                if (!cancel) setRows(res.data || []);
            } catch (e) {
                if (!cancel) setError(e.message);
            } finally {
                if (!cancel) setLoading(false);
            }
        })();
        return () => { cancel = true; };
    }, [open, withdrawalId]);

    const actionStyle = (action) => ({
        create: 'bg-emerald-100 text-emerald-700',
        update: 'bg-amber-100 text-amber-700',
        delete: 'bg-red-100 text-red-700',
    }[action] || 'bg-gray-100 text-gray-700');

    return (
        <ModalShell open={open} onClose={onClose} size="lg" fitScreen>
            <div className="flex items-center justify-between px-5 sm:px-6 py-3 shrink-0 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)]">
                <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
                    <span className="w-8 h-8 rounded-lg bg-[var(--background-color)] flex items-center justify-center">
                        <i className="fa-solid fa-clock-rotate-left"></i>
                    </span>
                    Withdraw History #{withdrawalId}
                </h2>
                <button onClick={onClose}
                    className="w-8 h-8 rounded-lg hover:bg-[var(--background-color)] flex items-center justify-center transition">
                    <i className="fa-solid fa-xmark"></i>
                </button>
            </div>

            <div className="overflow-y-auto p-5 sm:p-6 bg-[var(--background-color)] flex-1">
                {loading ? (
                    <div className="text-center p-10">
                        <i className="fa-solid fa-spinner fa-spin text-2xl"></i>
                    </div>
                ) : error ? (
                    <div className="text-center p-10 text-red-500 text-sm">{error}</div>
                ) : rows.length === 0 ? (
                    <div className="text-center p-10 text-sm">
                        <i className="fa-solid fa-inbox text-3xl mb-3 block"></i>
                        No history yet.
                    </div>
                ) : (
                    <div className="space-y-3">
                        {rows.map((r, idx) => (
                            <div key={r.id}
                                className="relative pl-10 pb-3"
                                style={{ animation: `timelineIn 300ms ease-out ${idx * 50}ms both` }}>
                                <div className={`absolute left-0 top-0 w-8 h-8 rounded-full flex items-center justify-center ${actionStyle(r.action)}`}>
                                    <i className={`fa-solid text-xs ${r.action === 'create' ? 'fa-plus' :
                                        r.action === 'delete' ? 'fa-trash' : 'fa-pen'}`}></i>
                                </div>
                                {idx < rows.length - 1 && (
                                    <div className="absolute left-4 top-8 bottom-0 w-px bg-[var(--second-background-color)]" />
                                )}

                                <div className="rounded-xl bg-[var(--second-background-color)] p-3">
                                    <div className="flex items-center justify-between gap-2 mb-1">
                                        <span className={`text-xs font-bold capitalize px-2 py-0.5 rounded-full ${actionStyle(r.action)}`}>
                                            {r.action}
                                        </span>
                                        <span className="text-[11px]">{fmtDate(r.created_at)}</span>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        {r.changed_by_image ? (
                                            <img
                                                src={`${API_BASE}${r.changed_by_image}`}
                                                alt=""
                                                className="w-7 h-7 rounded-full object-cover"
                                            />
                                        ) : (
                                            <div className="w-7 h-7 rounded-full bg-[var(--background-color)] flex items-center justify-center text-xs font-bold">
                                                {initials(r.changed_by_name || r.changed_by_username)}
                                            </div>
                                        )}
                                        <div className="min-w-0">
                                            <p className="text-xs font-medium truncate">
                                                {r.changed_by_name || r.changed_by_username || '—'}
                                            </p>
                                            <p className="text-[10px] truncate capitalize">
                                                {r.changed_by_role || ''}
                                            </p>
                                        </div>
                                    </div>

                                    {r.changes && (
                                        <div className="mt-2 pt-2 border-t border-[var(--background-color)]">
                                            {r.changes.total_items != null && (
                                                <p className="text-[11px]">
                                                    <span >Items:</span>{' '}
                                                    <span className="font-medium">{r.changes.total_items}</span>
                                                    {r.changes.total_price != null && (
                                                        <>
                                                            {' · '}
                                                            <span >Total:</span>{' '}
                                                            <span className="font-medium text-emerald-600 bg-emerald-100 px-1 rounded">
                                                                ${Number(r.changes.total_price).toFixed(2)}
                                                            </span>
                                                        </>
                                                    )}
                                                </p>
                                            )}
                                            {Array.isArray(r.changes.items) && r.changes.items.length > 0 && (
                                                <div className="text-[11px] mt-1">
                                                    {r.changes.items.map((item, index) => (
                                                        <p key={`${item.stationary_id}-${index}`}>
                                                            {item.name}: {item.quantity}{item.unit ? ` ${item.unit}` : ''}
                                                        </p>
                                                    ))}
                                                </div>
                                            )}
                                            {r.action === 'delete' && Array.isArray(r.changes.restored_items) && (
                                                <div className="text-[11px] mt-1 opacity-70">
                                                    <p>Restored {r.changes.restored_items.length} item(s) to stock.</p>
                                                    {r.changes.restored_items.map((item, index) => (
                                                        <p key={`${item.stationary_id}-${index}`}>
                                                            {item.name}: {item.quantity}{item.unit ? ` ${item.unit}` : ''}
                                                        </p>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <style>{`
        @keyframes timelineIn {
          from { opacity: 0; transform: translateX(-8px); }
          to   { opacity: 1; transform: translateX(0); }
        }
      `}</style>
        </ModalShell>
    );
}