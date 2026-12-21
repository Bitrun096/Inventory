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

const departmentApi = {
    getHistory: (id) => request(`/api/departments/${id}/history`),
};

function buildImageUrl(path) {
    if (!path) return null;
    const p = String(path).replace(/\\/g, '/');
    return `${API_BASE_URL}${p.startsWith('/') ? p : `/${p}`}`;
}

const ACTION_STYLE = {
    create: { bg: 'bg-emerald-100', text: 'text-emerald-700', border: 'border-emerald-200', icon: 'fa-plus', label: 'Created', dot: 'bg-emerald-500' },
    update: { bg: 'bg-amber-100', text: 'text-amber-700', border: 'border-amber-200', icon: 'fa-pen', label: 'Updated', dot: 'bg-amber-500' },
    delete: { bg: 'bg-red-100', text: 'text-red-700', border: 'border-red-200', icon: 'fa-trash', label: 'Deleted', dot: 'bg-red-500' },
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
                <img src={url} alt={name || ''} onError={() => setFailed(true)}
                    className={`${size} object-cover border border-white shadow-sm`} />
            )}
            {showInitials && (
                <div className={`${size} bg-[var(--background-color)] flex items-center justify-center font-bold`}>
                    {initials ? initials(name) : (name || '?').charAt(0).toUpperCase()}
                </div>
            )}
        </div>
    );
}

export default function History_add_department({
    open, departmentId, departmentName, onClose, ModalShell, fmtDate, initials,
}) {
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!open || !departmentId) return;
        let cancelled = false;
        (async () => {
            setLoading(true);
            setError('');
            try {
                const res = await departmentApi.getHistory(departmentId);
                if (!cancelled) setHistory(res.data || []);
            } catch (e) {
                if (!cancelled) setError(e.message);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [open, departmentId]);

    return (
        <ModalShell open={open} onClose={onClose} size="lg" fitScreen>
            <div className="flex items-center justify-between px-5 sm:px-6 py-3 shrink-0 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)]">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-[var(--background-color)] flex items-center justify-center shrink-0">
                        <i className="fa-solid fa-clock-rotate-left"></i>
                    </span>
                    <div className="min-w-0">
                        <h2 className="text-base sm:text-lg font-bold truncate">History — {departmentName}</h2>
                        <p className="text-xs">Who created or updated this department</p>
                    </div>
                </div>
                <button onClick={onClose}
                    className="w-8 h-8 rounded-lg hover:bg-[var(--background-color)] flex items-center justify-center transition shrink-0">
                    <i className="fa-solid fa-xmark"></i>
                </button>
            </div>

            <div className="overflow-y-auto px-5 sm:px-6 py-4 flex-1 bg-[var(--background-color)] text-[var(--text-color)] rounded-b-2xl">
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
                        <i className="fa-solid fa-inbox text-4xl opacity-50 mb-3 block"></i>
                        <p className="font-medium">No history recorded yet</p>
                    </div>
                ) : (
                    <ol className="relative border-l-2 border-[var(--second-background-color)] ml-3 space-y-5">
                        {history.map((entry, idx) => {
                            const s = ACTION_STYLE[entry.action] || ACTION_STYLE.update;
                            const who = entry.changed_by_name || entry.changed_by_username || 'Unknown';
                            return (
                                <li key={entry.id} className="ml-5 relative"
                                    style={{ animation: `timelineIn 300ms ease-out ${idx * 50}ms both` }}>
                                    <span className={`absolute -left-[28px] top-15 w-4 h-4 rounded-full border-2 border-[var(--background-color)] ${s.dot}`} />
                                    <div className="rounded-xl bg-[var(--second-background-color)] p-3 sm:p-4 shadow-sm">
                                        <div className="flex items-start justify-between gap-3 mb-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <Avatar imagePath={entry.changed_by_image} name={who} initials={initials} />
                                                <div className="min-w-0">
                                                    <p className="text-sm font-semibold truncate">{who}</p>
                                                    <p className="text-[11px] truncate">
                                                        @{entry.changed_by_username || 'unknown'}
                                                        {entry.changed_by_role && <> · <span className="capitalize">{entry.changed_by_role}</span></>}
                                                    </p>
                                                </div>
                                            </div>
                                            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold shrink-0 ${s.bg} ${s.text} ${s.border}`}>
                                                <i className={`fa-solid ${s.icon} mr-1`}></i>{s.label}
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
        </ModalShell>
    );
}

function ChangesBlock({ action, changes }) {
    if (!changes) return null;
    if (action === 'create' || action === 'delete') {
        return (
            <div className="space-y-1.5 mt-2 pt-2 border-t border-[var(--text-color)]/10">
                {Object.entries(changes).map(([k, v]) => (
                    <div key={k} className="flex items-start gap-2 text-xs">
                        <span className="font-semibold capitalize min-w-[100px]">{k.replace(/_/g, ' ')}</span>
                        <span className="break-all">{fmtVal(v)}</span>
                    </div>
                ))}
            </div>
        );
    }
    const entries = Object.entries(changes);
    if (!entries.length) return <p className="text-xs opacity-60 italic">No field changes recorded</p>;
    return (
        <div className="space-y-1.5 mt-2 pt-2 border-t border-[var(--text-color)]/10">
            {entries.map(([field, diff]) => (
                <div key={field} className="flex items-start gap-2 text-xs flex-wrap">
                    <span className="font-semibold capitalize min-w-[100px]">{field.replace(/_/g, ' ')}</span>
                    {diff && typeof diff === 'object' && 'from' in diff && 'to' in diff ? (
                        <span className="break-all">
                            <code className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 line-through">{fmtVal(diff.from)}</code>
                            <i className="fa-solid fa-arrow-right mx-1.5 opacity-50"></i>
                            <code className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">{fmtVal(diff.to)}</code>
                        </span>
                    ) : <span className="break-all">{fmtVal(diff)}</span>}
                </div>
            ))}
        </div>
    );
}