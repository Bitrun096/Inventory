import React, { useCallback, useEffect, useRef, useState } from 'react';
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
    if (!res.ok || json.success === false) throw new Error(json.message || 'Request failed');
    return json;
}

const notificationApi = {
    lowStock: () => request('/api/restock?scope=low&limit=100'),
    requestNotifications: () => request('/api/notifications/item-requests?limit=20'),
    markRequestRead: (id) => request(`/api/notifications/item-requests/${id}/read`, { method: 'PATCH' }),
    markAllRequestsRead: () => request('/api/notifications/item-requests/read-all', { method: 'PATCH' }),
};

const TYPE_STYLE = {
    low_stock: { bg: 'bg-amber-100', text: 'text-amber-700', icon: 'fa-triangle-exclamation', dot: 'bg-amber-500' },
    out_of_stock: { bg: 'bg-red-100', text: 'text-red-700', icon: 'fa-circle-xmark', dot: 'bg-red-500' },
    new_request: { bg: 'bg-blue-100', text: 'text-blue-700', icon: 'fa-file-circle-plus', dot: 'bg-blue-500' },
    approved: { bg: 'bg-emerald-100', text: 'text-emerald-700', icon: 'fa-circle-check', dot: 'bg-emerald-500' },
    rejected: { bg: 'bg-red-100', text: 'text-red-700', icon: 'fa-circle-xmark', dot: 'bg-red-500' },
};

const EMPTY_REQUEST_UNREAD_BY_TYPE = { new_request: 0, approved: 0, rejected: 0 };

export default function Notification({
    onNavigateToRestock,
    onNavigateToRequest,
    onUnreadCountChange,
    canNavigateToRestock = true,
    showStockAlerts = true,
    pollMs = 15000,
}) {
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState([]);
    const [stockAlertCount, setStockAlertCount] = useState(0);
    const [requestItems, setRequestItems] = useState([]);
    const [requestUnreadCount, setRequestUnreadCount] = useState(0);
    const [requestUnreadByType, setRequestUnreadByType] = useState(EMPTY_REQUEST_UNREAD_BY_TYPE);
    const [loading, setLoading] = useState(false);
    const [requestLoading, setRequestLoading] = useState(false);
    const [error, setError] = useState('');
    const [requestError, setRequestError] = useState('');
    const wrapRef = useRef(null);
    const audioContextRef = useRef(null);
    const requestNotificationsLoadedRef = useRef(false);
    const latestRequestNotificationIdRef = useRef(0);

    const loadAlerts = useCallback(async (showLoading = false) => {
        if (!showStockAlerts) return;
        if (showLoading) setLoading(true);
        try {
            const res = await notificationApi.lowStock();
            setItems(res.data || []);
            setStockAlertCount(Number(res.summary?.alert) || 0);
            setError('');
        } catch (e) {
            setError(e.message);
            console.error('[notifications/stock-alert-count]', e);
        } finally {
            if (showLoading) setLoading(false);
        }
    }, [showStockAlerts]);

    const unlockSound = useCallback(() => {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        try {
            if (!audioContextRef.current) audioContextRef.current = new AudioContextClass();
            if (audioContextRef.current.state === 'suspended') {
                audioContextRef.current.resume().catch((audioError) => {
                    console.warn('[notifications/sound]', audioError);
                });
            }
        } catch (audioError) {
            console.warn('[notifications/sound]', audioError);
        }
    }, []);

    const playNotificationSound = useCallback(() => {
        const context = audioContextRef.current;
        if (!context || context.state !== 'running') return;
        try {
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            const start = context.currentTime;
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(880, start);
            oscillator.frequency.setValueAtTime(1174.66, start + 0.09);
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(0.12, start + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
            oscillator.connect(gain);
            gain.connect(context.destination);
            oscillator.start(start);
            oscillator.stop(start + 0.35);
        } catch (audioError) {
            console.warn('[notifications/sound]', audioError);
        }
    }, []);

    useEffect(() => {
        const unlock = () => unlockSound();
        document.addEventListener('pointerdown', unlock, { once: true });
        document.addEventListener('keydown', unlock, { once: true });
        return () => {
            document.removeEventListener('pointerdown', unlock);
            document.removeEventListener('keydown', unlock);
        };
    }, [unlockSound]);

    useEffect(() => () => {
        const context = audioContextRef.current;
        if (context && context.state !== 'closed') {
            context.close().catch((audioError) => {
                console.warn('[notifications/sound]', audioError);
            });
        }
    }, []);

    const loadRequestNotifications = useCallback(async (showLoading = false) => {
        if (showLoading) setRequestLoading(true);
        try {
            const res = await notificationApi.requestNotifications();
            const nextItems = res.data || [];
            const latestId = nextItems.reduce(
                (maxId, item) => Math.max(maxId, Number(item.id) || 0),
                0
            );
            const hasNewUnread = requestNotificationsLoadedRef.current
                && nextItems.some((item) =>
                    Number(item.id) > latestRequestNotificationIdRef.current
                    && Number(item.is_read) === 0
                );
            if (hasNewUnread) playNotificationSound();
            latestRequestNotificationIdRef.current = Math.max(
                latestRequestNotificationIdRef.current,
                latestId
            );
            requestNotificationsLoadedRef.current = true;
            setRequestItems(nextItems);
            setRequestUnreadCount(Number(res.unread_count) || 0);
            const nextUnreadByType = {
                ...EMPTY_REQUEST_UNREAD_BY_TYPE,
                ...(res.unread_by_type || {}),
            };
            setRequestUnreadByType(nextUnreadByType);
            onUnreadCountChange?.(nextUnreadByType);
            setRequestError('');
        } catch (e) {
            setRequestError(e.message);
            console.error('[notifications/request-notifications]', e);
        } finally {
            if (showLoading) setRequestLoading(false);
        }
    }, [onUnreadCountChange, playNotificationSound]);

    useEffect(() => {
        if (showStockAlerts) loadAlerts(true);
        loadRequestNotifications(true);
        const timer = setInterval(() => {
            if (showStockAlerts) loadAlerts();
            loadRequestNotifications();
        }, pollMs);
        const handleStockUpdate = () => loadAlerts();
        const handleRequestUpdate = () => loadRequestNotifications();
        window.addEventListener('stock-alerts-updated', handleStockUpdate);
        window.addEventListener('request-notifications-updated', handleRequestUpdate);
        return () => {
            clearInterval(timer);
            window.removeEventListener('stock-alerts-updated', handleStockUpdate);
            window.removeEventListener('request-notifications-updated', handleRequestUpdate);
        };
    }, [loadAlerts, loadRequestNotifications, pollMs, showStockAlerts]);

    useEffect(() => {
        if (!open) return;
        if (showStockAlerts) loadAlerts(true);
        loadRequestNotifications(true);
    }, [open, loadAlerts, loadRequestNotifications, showStockAlerts]);

    useEffect(() => {
        if (!open) return;
        const onDoc = (e) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
        };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, [open]);

    const handleClickItem = (item) => {
        setOpen(false);
        onNavigateToRestock?.(item.id);
    };

    const handleClickRequestNotification = async (item) => {
        try {
            await notificationApi.markRequestRead(item.id);
            setRequestItems((current) =>
                current.map((notification) =>
                    notification.id === item.id ? { ...notification, is_read: 1 } : notification
                )
            );
            if (!Number(item.is_read)) {
                setRequestUnreadCount((count) => Math.max(0, count - 1));
                const nextUnreadByType = {
                    ...requestUnreadByType,
                    [item.type]: Math.max(0, (Number(requestUnreadByType[item.type]) || 0) - 1),
                };
                setRequestUnreadByType(nextUnreadByType);
                onUnreadCountChange?.(nextUnreadByType);
            }
            setOpen(false);
            window.dispatchEvent(new Event('request-notifications-updated'));
            onNavigateToRequest?.(item);
        } catch (e) {
            setRequestError(e.message);
        }
    };

    const handleMarkAllRequestsRead = async () => {
        try {
            await notificationApi.markAllRequestsRead();
            setRequestItems((current) => current.map((item) => ({ ...item, is_read: 1 })));
            setRequestUnreadCount(0);
            setRequestUnreadByType(EMPTY_REQUEST_UNREAD_BY_TYPE);
            onUnreadCountChange?.(EMPTY_REQUEST_UNREAD_BY_TYPE);
            window.dispatchEvent(new Event('request-notifications-updated'));
        } catch (e) {
            setRequestError(e.message);
        }
    };

    const totalAlertCount = stockAlertCount + requestUnreadCount;

    return (
        <div className="relative" ref={wrapRef}>
            <button
                onClick={() => {
                    unlockSound();
                    setOpen((value) => !value);
                }}
                className="relative w-10 h-10 rounded-xl bg-[var(--second-background-color)] shadow-md cursor-pointer
                   flex items-center justify-center hover:scale-105 active:scale-95 transition"
                title="Notifications"
            >
                <i className="fa-solid fa-bell"></i>
                {totalAlertCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full
                           bg-red-500 text-white text-[10px] font-bold flex items-center justify-center
                           shadow-md ring-2 ring-white">
                        {totalAlertCount > 99 ? '99+' : totalAlertCount}
                    </span>
                )}
            </button>

            {open && (
                <div
                    className="absolute right-0 mt-2 w-80 sm:w-96 max-h-[70vh] bg-[var(--background-color)]
                     rounded-2xl shadow-2xl overflow-hidden z-50 flex flex-col
                     border border-[var(--second-background-color)]"
                    style={{ animation: 'popIn 150ms ease-out' }}
                >
                    <div className="flex items-center justify-between px-4 py-3 shrink-0
                          bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)]">
                        <div className="flex items-center gap-2">
                            <i className="fa-solid fa-bell"></i>
                            <span className="font-bold text-sm">Notifications</span>
                            {totalAlertCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-bold">
                                    {totalAlertCount > 99 ? '99+' : totalAlertCount}
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="overflow-y-auto flex flex-1 flex-col">
                        {showStockAlerts && (
                            <section className="order-2 border-t border-[var(--second-background-color)]">
                                <h3 className="px-4 pt-3 pb-2 text-xs font-bold uppercase ">Stock alerts</h3>
                                {loading ? (
                                    <div className="p-4 space-y-2">
                                        {[1, 2, 3].map((index) => (
                                            <div key={index} className="h-14 rounded-lg bg-[var(--second-background-color)] animate-pulse" />
                                        ))}
                                    </div>
                                ) : error ? (
                                    <div className="p-4 text-center text-sm text-red-500">
                                        <i className="fa-solid fa-circle-xmark mr-1"></i>{error}
                                    </div>
                                ) : items.length === 0 ? (
                                    <div className="px-4 pb-4 text-center text-sm ">No low or out-of-stock items</div>
                                ) : (
                                    <ul>
                                        {items.map((item) => {
                                            const isOut = Boolean(item.is_out) || Number(item.quantity) === 0;
                                            const style = TYPE_STYLE[isOut ? 'out_of_stock' : 'low_stock'];
                                            const threshold = Number(item.low_stock_threshold ?? 5);
                                            return (
                                                <li key={item.id}>
                                                    <button
                                                        onClick={() => handleClickItem(item)}
                                                        disabled={!canNavigateToRestock}
                                                        title={canNavigateToRestock ? 'Open this item in Restock' : 'You do not have Restock permission'}
                                                        className={`w-full text-left px-4 py-3 flex items-start gap-3 transition
                                                            ${canNavigateToRestock
                                                                ? 'hover:bg-[var(--second-background-color)] cursor-pointer'
                                                                : 'cursor-not-allowed'}`}
                                                    >
                                                        <span className={`w-9 h-9 rounded-lg ${style.bg} ${style.text} flex items-center justify-center shrink-0`}>
                                                            <i className={`fa-solid ${style.icon} text-sm`}></i>
                                                        </span>
                                                        <div className="flex-1 min-w-0">
                                                            <p className="font-semibold text-sm truncate">
                                                                {isOut ? 'Out of stock' : 'Low stock'}: {item.name}
                                                            </p>
                                                            {item.unit && <p className="text-[10px] mt-0.5">ឯកតា: {item.unit}</p>}
                                                            <p className="text-[12px] line-clamp-2 break-words mt-0.5">
                                                                {isOut
                                                                    ? `${item.name} is out of stock. Restock now.`
                                                                    : `${item.name} is low: ${item.quantity}${item.unit ? ` ${item.unit}` : ''} left (threshold ${threshold}).`}
                                                            </p>
                                                            <p className="text-[10px] mt-1">
                                                                <i className="fa-solid fa-boxes-stacked mr-1"></i>
                                                                {item.quantity}{item.unit ? ` ${item.unit}` : ''} in stock · click to restock
                                                            </p>
                                                        </div>
                                                        <i className="fa-solid fa-chevron-right text-[10px] self-center"></i>
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </section>
                        )}

                        <section className="order-1">
                            <div className="flex items-center justify-between px-4 pt-3 pb-2">
                                <h3 className="text-xs font-bold uppercase ">Request notifications</h3>
                                {requestUnreadCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={handleMarkAllRequestsRead}
                                        className="text-[10px] font-semibold text-blue-600 hover:underline"
                                    >
                                        Mark all read
                                    </button>
                                )}
                            </div>
                            {requestLoading ? (
                                <div className="p-4 space-y-2">
                                    {[1, 2].map((index) => (
                                        <div key={index} className="h-16 rounded-lg bg-[var(--second-background-color)] animate-pulse" />
                                    ))}
                                </div>
                            ) : requestError ? (
                                <div className="p-4 text-center text-sm text-red-500">{requestError}</div>
                            ) : requestItems.length === 0 ? (
                                <div className="px-4 pb-5 text-center text-sm ">No request notifications</div>
                            ) : (
                                <ul>
                                    {requestItems.map((item) => {
                                        const style = TYPE_STYLE[item.type] || TYPE_STYLE.new_request;
                                        const unread = Number(item.is_read) === 0;
                                        return (
                                            <li key={item.id}>
                                                <button
                                                    type="button"
                                                    onClick={() => handleClickRequestNotification(item)}
                                                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition hover:bg-[var(--second-background-color)]
                                                        ${unread ? 'bg-[var(--second-background-color)]/40' : ''}`}
                                                >
                                                    <span className={`w-9 h-9 rounded-lg ${style.bg} ${style.text} flex items-center justify-center shrink-0`}>
                                                        <i className={`fa-solid ${style.icon} text-sm`}></i>
                                                    </span>
                                                    <div className="flex-1 min-w-0">
                                                        <p className={`text-sm truncate ${unread ? 'font-bold' : 'font-medium'}`}>
                                                            {item.title}
                                                        </p>
                                                        <p className="text-xs mt-0.5 line-clamp-2 break-words">{item.message}</p>
                                                        <p className="text-[10px] mt-1 ">
                                                            {item.request_code} · {new Date(item.created_at).toLocaleString()}
                                                        </p>
                                                    </div>
                                                    {unread && <span className="w-2 h-2 rounded-full bg-red-500 shrink-0 mt-2" />}
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </section>
                    </div>

                    <div className="px-4 py-2 text-[10px]  shrink-0 border-t border-[var(--second-background-color)]">
                        <i className="fa-solid fa-circle-info mr-1"></i>
                        Click a request notification to open the related request. New notifications play a sound.
                    </div>
                </div>
            )}

            <style>{`
        @keyframes popIn {
          from { opacity: 0; transform: translateY(-6px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>
        </div>
    );
}