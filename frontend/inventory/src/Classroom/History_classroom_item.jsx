import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '../config/api';

const API_BASE = API_BASE_URL;
const getToken = () => localStorage.getItem('token');

async function request(path) {
    const res = await fetch(`${API_BASE}${path}`, {
        headers: {
            'Content-Type': 'application/json',
            ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
        },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) {
        throw new Error(json.message || `Request failed (${res.status})`);
    }
    return json;
}

const classroomItemApi = {
    getHistory: (id) => request(`/api/classroom-items/${id}/history`),
};

const IMG_BASE = API_BASE_URL;
function buildImageUrl(path) {
    if (!path) return null;
    const p = String(path).replace(/\\/g, '/');
    const normalized = p.startsWith('/') ? p : `/${p}`;
    return `${IMG_BASE}${normalized}`;
}

const ACTION_STYLE = {
    create: { bg: 'bg-emerald-100', text: 'text-emerald-700', border: 'border-emerald-200',
              icon: 'fa-plus', label: 'Created', dot: 'bg-emerald-500' },
    update: { bg: 'bg-amber-100', text: 'text-amber-700', border: 'border-amber-200',
              icon: 'fa-pen', label: 'Updated', dot: 'bg-amber-500' },
    delete: { bg: 'bg-red-100', text: 'text-red-700', border: 'border-red-200',
              icon: 'fa-trash', label: 'Deleted', dot: 'bg-red-500' },
};

function fmtVal(v) {
    if (v === null || v === undefined) return '—';
    if (typeof v === 'object') return JSON.stringify(v);
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    return String(v);
}

function Avatar({ imagePath, name, initials, size = 'w-8 h-8 rounded-full text-xs' }) {
    const [failed, setFailed] = useState(false);
    const url = buildImageUrl(imagePath);
    const showInitials = !url || failed;

    return (
        <div className={`relative ${size} shrink-0`}>
            {url && !failed && (
                <img
                    src={url}
                    alt={name || ''}
                    onError={() => setFailed(true)}
                    className={`${size} object-cover border border-white shadow-sm`}
                />
            )}
            {showInitials && (
                <div className={`${size} bg-[var(--background-color)] flex items-center justify-center font-bold`}>
                    {initials ? initials(name) : (name || '?').charAt(0).toUpperCase()}
                </div>
            )}
        </div>
    );
}

export default function History_classroom_item({
    open, classroomItemId, onClose, ModalShell, fmtDate, initials,
}) {
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!open || !classroomItemId) return;
        let cancelled = false;

        (async () => {
            setLoading(true); setError('');
            try {
                const res = await classroomItemApi.getHistory(classroomItemId);
                if (!cancelled) setHistory(res.data || []);
            } catch (e) {
                if (!cancelled) setError(e.message);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => { cancelled = true; };
    }, [open, classroomItemId]);

    return (
        <ModalShell open={open} onClose={onClose} size="lg" fitScreen>
            {/* Header */}
            <div className="flex items-center justify-between px-5 sm:px-6 py-3 shrink-0 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)]">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-[var(--background-color)] flex items-center justify-center shrink-0">
                        <i className="fa-solid fa-clock-rotate-left"></i>
                    </span>
                    <div className="min-w-0">
                        <h2 className="text-base sm:text-lg font-bold truncate">History — Classroom Items</h2>
                        <p className="text-xs">Who added or removed items</p>
                    </div>
                </div>
                <button
                    onClick={onClose}
                    className="w-8 h-8 rounded-lg hover:bg-[var(--background-color)] flex items-center justify-center transition shrink-0"
                >
                    <i className="fa-solid fa-xmark"></i>
                </button>
            </div>

            {/* Body */}
            <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-5 sm:px-6 py-4 bg-[var(--background-color)] text-[var(--text-color)] rounded-b-2xl">
                {loading ? (
                    <div className="space-y-3">
                        {Array.from({ length: 3 }).map((_, i) => (
                            <div key={i} className="animate-pulse flex items-start gap-3">
                                <div className="w-10 h-10 rounded-full bg-[var(--second-background-color)] shrink-0" />
                                <div className="flex-1">
                                    <div className="h-4 bg-[var(--second-background-color)] rounded w-1/2 mb-2" />
                                    <div className="h-3 bg-[var(--second-background-color)] rounded w-3/4" />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : error ? (
                    <div className="text-center py-10">
                        <i className="fa-solid fa-circle-xmark text-red-500 text-3xl mb-2 block"></i>
                        <p className="text-sm text-red-500">{error}</p>
                    </div>
                ) : history.length === 0 ? (
                    <div className="text-center py-10">
                        <i className="fa-solid fa-inbox text-4xl mb-3 block"></i>
                        <p className="font-medium">No history recorded yet</p>
                    </div>
                ) : (
                    <ol className="relative min-w-0 border-l-2 border-[var(--second-background-color)] ml-3 space-y-5">
                        {history.map((entry, idx) => {
                            const s = ACTION_STYLE[entry.action] || ACTION_STYLE.update;
                            const who = entry.changed_by_name || entry.changed_by_username || 'Unknown';
                            return (
                                <li
                                    key={entry.id}
                                    className="ml-5 min-w-0 relative"
                                    style={{ animation: `timelineIn 300ms ease-out ${idx * 50}ms both` }}
                                >
                                    <span className={`absolute -left-[28px] top-15 w-4 h-4 rounded-full border-2 border-[var(--background-color)] ${s.dot}`} />

                                    <div className="min-w-0 rounded-xl bg-[var(--second-background-color)] p-3 sm:p-4 shadow-sm">
                                        <div className="flex items-start justify-between gap-3 mb-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <Avatar
                                                    imagePath={entry.changed_by_image}
                                                    name={who}
                                                    initials={initials}
                                                    size="w-8 h-8 rounded-full text-xs"
                                                />
                                                <div className="min-w-0">
                                                    <p className="text-sm font-semibold truncate">{who}</p>
                                                    <p className="text-[11px] truncate">
                                                        @{entry.changed_by_username || 'unknown'}
                                                        {entry.changed_by_role && <> · <span className="capitalize">{entry.changed_by_role}</span></>}
                                                    </p>
                                                </div>
                                            </div>
                                            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold shrink-0
                                       ${s.bg} ${s.text} ${s.border}`}>
                                                <i className={`fa-solid ${s.icon} mr-1`}></i>
                                                {s.label}
                                            </span>
                                        </div>

                                        <p className="text-[11px] mb-2">
                                            <i className="fa-regular fa-clock mr-1"></i>
                                            {fmtDate ? fmtDate(entry.created_at) : new Date(entry.created_at).toLocaleString()}
                                        </p>

                                        <ChangesBlock action={entry.action} changes={entry.changes} />
                                    </div>
                                </li>
                            );
                        })}
                    </ol>
                )}
            </div>

            <style>{`
        @keyframes timelineIn {
          from { opacity: 0; transform: translateX(-10px); }
          to   { opacity: 1; transform: translateX(0); }
        }
      `}</style>
        </ModalShell>
    );
}

function ChangesBlock({ action, changes }) {
    if (!changes) return null;

    if (action === 'create' || action === 'delete') {
        return (
            <div className="min-w-0 space-y-1.5 mt-2 pt-2 border-t border-[var(--text-color)]/10">
                {Object.entries(changes).map(([k, v]) => {
                    // Items array — render nicely
                    if (k === 'items' && Array.isArray(v)) {
                        return (
                            <div key={k} className="text-xs">
                                <p className="font-semibold capitalize mb-1">Items</p>
                                <div className="space-y-1">
                                    {v.map((it, i) => (
                                        <div key={i} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--background-color)] px-2 py-1">
                                            <span className="min-w-0 flex-1 break-words">{it.name}</span>
                                            <span className="shrink-0 font-bold">
                                                ×{it.quantity}{it.unit ? ` ${it.unit}` : ''}
                                            </span>
                                            <span className="shrink-0 break-all rounded-xl bg-green-200 pl-2 pr-2 text-emerald-600">${fmtVal(it.total_price)}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        );
                    }
                    if (k === 'restored_items' && Array.isArray(v)) {
                        return (
                            <div key={k} className="text-xs">
                                <p className="font-semibold capitalize mb-1">Restored Items</p>
                                <div className="space-y-1">
                                    {v.map((it, i) => (
                                        <div key={i} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--background-color)] px-2 py-1">
                                            <span className="min-w-0 break-words">
                                                {it.name || `Stationary #${it.stationary_id || '—'}`}
                                            </span>
                                            <span className="shrink-0 font-medium">
                                                ×{it.quantity}{it.unit ? ` ${it.unit}` : ''}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        );
                    }
                    return (
                        <div key={k} className="flex items-start gap-2 text-xs">
                            <span className="font-semibold capitalize min-w-[100px]">{k.replace(/_/g, ' ')}</span>
                            <span className="break-all">{fmtVal(v)}</span>
                        </div>
                    );
                })}
            </div>
        );
    }

    const entries = Object.entries(changes);
    if (!entries.length) return <p className="text-xs italic">No field changes recorded</p>;

    return (
        <div className="min-w-0 space-y-1.5 mt-2 pt-2 border-t border-[var(--text-color)]/10">
            {entries.map(([field, diff]) => {
                if (field === 'items' && diff && Array.isArray(diff.from) && Array.isArray(diff.to)) {
                    return (
                        <div key={field} className="space-y-1.5 text-xs">
                            <p className="font-semibold capitalize">{field.replace(/_/g, ' ')}</p>
                            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                                {[["Before", diff.from], ["After", diff.to]].map(([label, items]) => (
                                    <div key={label} className="min-w-0 rounded-lg bg-[var(--background-color)] p-2">
                                        <p className="mb-1 font-medium">{label}</p>
                                        {items.length ? (
                                            <div className="space-y-1">
                                                {items.map((item, index) => (
                                                    <div key={`${item.name}-${index}`} className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                                                        <span className="min-w-0 break-words">{item.name}</span>
                                                        <span className="shrink-0 break-all text-right">
                                                            ×{item.quantity}{item.unit ? ` ${item.unit}` : ''} · ${fmtVal(item.total_price)}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : <span>—</span>}
                                    </div>
                                ))}
                            </div>
                        </div>
                    );
                }
                if (diff && typeof diff === 'object' && 'from' in diff && 'to' in diff) {
                    return (
                        <div key={field} className="flex items-start gap-2 text-xs flex-wrap">
                            <span className="font-semibold capitalize min-w-[100px]">{field.replace(/_/g, ' ')}</span>
                            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-y-1 break-all">
                                <code className="max-w-full whitespace-normal break-all px-1.5 py-0.5 rounded bg-red-100 text-red-700 line-through">
                                    {fmtVal(diff.from)}
                                </code>
                                <i className="fa-solid fa-arrow-right mx-1.5"></i>
                                <code className="max-w-full whitespace-normal break-all px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                                    {fmtVal(diff.to)}
                                </code>
                            </span>
                        </div>
                    );
                }
                return (
                    <div key={field} className="flex min-w-0 items-start gap-2 text-xs">
                        <span className="font-semibold capitalize min-w-[100px]">{field.replace(/_/g, ' ')}</span>
                        <span className="min-w-0 flex-1 break-all">{fmtVal(diff)}</span>
                    </div>
                );
            })}
        </div>
    );
}