import { useEffect, useState } from 'react';
import { API_BASE_URL } from '../config/api';

const API_BASE = API_BASE_URL;
const getToken = () => localStorage.getItem('token');

async function fetchHistory(requestId) {
    const res = await fetch(`${API_BASE}/api/item-requests/${requestId}/history`, {
        headers: {
            'Content-Type': 'application/json',
            ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
        },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) {
        throw new Error(json.message || `Request failed (${res.status})`);
    }
    return json.data || [];
}

const ACTION_STYLES = {
    create: { label: 'Submitted', icon: 'fa-paper-plane', bg: 'bg-emerald-100', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500' },
    approve: { label: 'Approved', icon: 'fa-check', bg: 'bg-emerald-100', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500' },
    reject: { label: 'Rejected', icon: 'fa-xmark', bg: 'bg-red-100', text: 'text-red-700', border: 'border-red-200', dot: 'bg-red-500' },
    update: { label: 'Updated', icon: 'fa-pen', bg: 'bg-amber-100', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500' },
};

function getInitials(name) {
    return (name || '?').trim().charAt(0).toUpperCase();
}

function imageUrl(path) {
    if (!path) return null;
    const normalized = String(path).replace(/\\/g, '/');
    return `${API_BASE}${normalized.startsWith('/') ? normalized : `/${normalized}`}`;
}

function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

function formatValue(value) {
    if (value === null || typeof value === 'undefined' || value === '') return '—';
    if (typeof value === 'object') return JSON.stringify(value);
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return String(value);
}

function formatMoney(value) {
    if (value === null || typeof value === 'undefined' || value === '') return '—';
    const amount = Number(value);
    return Number.isFinite(amount) ? `$${amount.toFixed(2)}` : '—';
}

function Avatar({ imagePath, name, initials, size = 'w-8 h-8 rounded-full text-xs' }) {
    const [failed, setFailed] = useState(false);
    const url = imageUrl(imagePath);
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
                    {initials ? initials(name) : getInitials(name)}
                </div>
            )}
        </div>
    );
}

function ChangesBlock({ changes }) {
    if (!changes || typeof changes !== 'object') return null;

    const itemKey = Array.isArray(changes.approved_items)
        ? 'approved_items'
        : Array.isArray(changes.items)
            ? 'items'
            : null;
    const items = itemKey ? changes[itemKey] : null;
    const otherChanges = Object.entries(changes).filter(([key]) => key !== itemKey);
    const fieldLabel = (field) => field === 'unit' ? 'ឯកតា' : field.replace(/_/g, ' ');
    const hasItems = Array.isArray(items) && items.length > 0;

    return (
        <div className="space-y-1.5 mt-2 pt-2 border-t border-[var(--text-color)]/10">
            {Array.isArray(items) && items.map((item, index) => {
                const itemName = item.item_name || item.name || `Item ${index + 1}`;
                const quantity = `${item.quantity ?? '—'}${item.unit ? ` ${item.unit}` : ''}`;
                return (
                    <div key={item.item_request_item_id || `${item.stationary_id || 'item'}-${index}`} className="flex items-start gap-2 text-xs">
                        <span className="font-semibold capitalize min-w-[100px]">{itemName}</span>
                        <span className="break-all">
                            {quantity} · <span>Price/unit:</span> {formatMoney(item.price_per_unit)}
                            {' · '}<span>Total price:</span> {formatMoney(item.total_price)}
                        </span>
                    </div>
                );
            })}
            {otherChanges.map(([key, value]) => (
                <div key={key} className="flex items-start gap-2 text-xs">
                    <span className="font-semibold capitalize min-w-[100px]">{fieldLabel(key)}</span>
                    <span className="break-all">{formatValue(value)}</span>
                </div>
            ))}
            {!hasItems && !otherChanges.length && <p className="text-xs italic">No field changes recorded</p>}
        </div>
    );
}

export default function History_approve({
    open,
    requestId,
    requestCode,
    onClose,
    fmtDate = formatDate,
    initials = getInitials,
}) {
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!open || !requestId) return undefined;
        let cancelled = false;

        const loadHistory = async () => {
            setLoading(true);
            setError('');
            setHistory([]);
            try {
                const data = await fetchHistory(requestId);
                if (!cancelled) setHistory(data);
            } catch (loadError) {
                if (!cancelled) setError(loadError.message || 'Failed to load request history');
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        loadHistory();
        return () => { cancelled = true; };
    }, [open, requestId]);

    return (
        <ModalShell open={open} onClose={onClose} size="lg" fitScreen>
            <div className="flex items-center justify-between px-5 sm:px-6 py-3 shrink-0 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)]">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-[var(--background-color)] flex items-center justify-center shrink-0">
                        <i className="fa-solid fa-clock-rotate-left"></i>
                    </span>
                    <div className="min-w-0">
                        <h2 className="text-base sm:text-lg font-bold truncate">History — {requestCode}</h2>
                        <p className="text-xs">Who submitted or updated this request</p>
                    </div>
                </div>
                <button
                    onClick={onClose}
                    className="w-8 h-8 rounded-lg hover:bg-[var(--background-color)] flex items-center justify-center transition shrink-0"
                >
                    <i className="fa-solid fa-xmark"></i>
                </button>
            </div>

            <div className="overflow-y-auto px-5 sm:px-6 py-4 flex-1 bg-[var(--background-color)] text-[var(--text-color)] rounded-b-2xl">
                {loading ? (
                    <div className="space-y-3">
                        {Array.from({ length: 3 }).map((_, index) => (
                            <div key={index} className="animate-pulse flex items-start gap-3">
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
                    <ol className="relative border-l-2 border-[var(--second-background-color)] ml-3 space-y-5">
                        {history.map((entry, index) => {
                            const action = ACTION_STYLES[entry.action] || ACTION_STYLES.update;
                            const name = entry.changed_by_name || entry.changed_by_username || 'Unknown';
                            return (
                                <li
                                    key={entry.id}
                                    className="ml-5 relative"
                                    style={{ animation: `timelineIn 300ms ease-out ${index * 50}ms both` }}
                                >
                                    <span className={`absolute -left-[28px] top-15 w-4 h-4 rounded-full border-2 border-[var(--background-color)] ${action.dot}`} />

                                    <div className="rounded-xl bg-[var(--second-background-color)] p-3 sm:p-4 shadow-sm">
                                        <div className="flex items-start justify-between gap-3 mb-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <Avatar
                                                    imagePath={entry.changed_by_image}
                                                    name={name}
                                                    initials={initials}
                                                    size="w-8 h-8 rounded-full text-xs"
                                                />
                                                <div className="min-w-0">
                                                    <p className="text-sm font-semibold truncate">{name}</p>
                                                    <p className="text-[11px] truncate">
                                                        @{entry.changed_by_username || 'unknown'}
                                                        {entry.changed_by_role && <> · <span className="capitalize">{entry.changed_by_role}</span></>}
                                                    </p>
                                                </div>
                                            </div>
                                            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold shrink-0 ${action.bg} ${action.text} ${action.border}`}>
                                                <i className={`fa-solid ${action.icon} mr-1`}></i>
                                                {action.label}
                                            </span>
                                        </div>
                                        <p className="text-[11px] mb-2">
                                            <i className="fa-regular fa-clock mr-1"></i>
                                            {fmtDate(entry.created_at)}
                                        </p>
                                        <ChangesBlock changes={entry.changes} />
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

function ModalShell({ open, onClose, children, size = 'md', fitScreen = false }) {
    useEffect(() => {
        if (!open) return undefined;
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4" style={{ animation: 'overlayFade 200ms ease-out' }}>
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
            <div
                className={`relative bg-white rounded-2xl shadow-2xl w-full ${sizeClass} flex flex-col overflow-hidden ${fitScreen ? 'max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)]' : 'max-h-[90vh]'}`}
                style={{ animation: 'modalEnter 300ms cubic-bezier(0.34, 1.56, 0.64, 1)' }}
            >
                {children}
            </div>
            <style>{`
        @keyframes timelineIn {
          from { opacity: 0; transform: translateX(-8px); }
          to   { opacity: 1; transform: translateX(0); }
        }
      `}</style>
        </div>
    );
}