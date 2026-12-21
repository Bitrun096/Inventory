import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '../config/api';

// API (inlined)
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

const restockApi = {
  getHistory: (id) => request(`/api/restock/${id}/history`),
};

const IMG_BASE = API_BASE_URL;

function buildImageUrl(path) {
  if (!path) return null;
  const p = String(path).replace(/\\/g, '/');
  const normalized = p.startsWith('/') ? p : `/${p}`;
  return `${IMG_BASE}${normalized}`;
}

function fmtMoney(v) {
  const n = Number(v);
  return isNaN(n) ? '—' : n.toFixed(2);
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

export default function History_restock_stationary({
  open, stationaryId, stationaryName, onClose, ModalShell, fmtDate, initials,
}) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !stationaryId) return;
    let cancelled = false;

    (async () => {
      setLoading(true); setError('');
      try {
        const res = await restockApi.getHistory(stationaryId);
        if (!cancelled) setHistory(res.data || []);
      } catch (e) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [open, stationaryId]);

  const totals = history.reduce((acc, r) => {
    acc.added += Number(r.quantity_added) || 0;
    acc.cost  += Number(r.total_cost) || 0;
    return acc;
  }, { added: 0, cost: 0 });

  return (
    <ModalShell open={open} onClose={onClose} size="lg" fitScreen>
      {/* Header */}
      <div className="flex items-center justify-between px-5 sm:px-6 py-3 shrink-0
                      bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-[var(--background-color)] flex items-center justify-center shrink-0">
            <i className="fa-solid fa-boxes-stacked"></i>
          </span>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold truncate">
              Restock History — {stationaryName}
            </h2>
            <p className="text-xs">Every time stock was added to this item</p>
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
      <div className="overflow-y-auto px-5 sm:px-6 py-4 flex-1 bg-[var(--background-color)]
                      text-[var(--text-color)] rounded-b-2xl">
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
            <i className="fa-solid fa-inbox text-4xl mb-3 block "></i>
            <p className="font-medium">No restocks recorded yet</p>
            <p className="text-xs  mt-1">Restock this item to start tracking its history</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 mb-4">
              <div className="rounded-xl bg-[var(--second-background-color)] p-3 flex items-center gap-3">
                <span className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center">
                  <i className="fa-solid fa-arrow-up"></i>
                </span>
                <div>
                  <p className="text-[10px]">Total added</p>
                  <p className="font-bold text-lg">+{totals.added}</p>
                </div>
              </div>
              <div className="rounded-xl bg-[var(--second-background-color)] p-3 flex items-center gap-3">
                <span className="w-9 h-9 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center">
                  <i className="fa-solid fa-receipt"></i>
                </span>
                <div>
                  <p className="text-[10px]">Restock events</p>
                  <p className="font-bold text-lg">{history.length}</p>
                </div>
              </div>
            </div>

            <ol className="relative border-l-2 border-[var(--second-background-color)] ml-3 space-y-5">
              {history.map((entry, idx) => {
                const isRestock = entry.action === 'restock';
                const who = entry.changed_by_name || entry.changed_by_username || 'System';
                const afterLow = Number(entry.quantity_after) <= 5;
                const unitLabel = entry.unit || entry.display_unit;

                return (
                  <li
                    key={entry.id}
                    className="ml-5 relative"
                    style={{ animation: `timelineIn 300ms ease-out ${idx * 50}ms both` }}
                  >
                    <span
                      className={`absolute -left-[28px] top-4 w-4 h-4 rounded-full border-2
                        border-[var(--background-color)] ${
                          isRestock ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                    />

                    <div className="rounded-xl bg-[var(--second-background-color)] p-3 sm:p-4 shadow-sm">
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
                            </p>
                          </div>
                        </div>

                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold shrink-0
                            ${isRestock
                              ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                              : 'bg-amber-100 text-amber-700 border-amber-200'}`}
                        >
                          <i className={`fa-solid ${isRestock ? 'fa-plus' : 'fa-pen'} mr-1`}></i>
                          {isRestock ? 'Restock' : 'Adjust'}
                        </span>
                      </div>

                      <p className="text-[11px] mb-2 ">
                        <i className="fa-regular fa-clock mr-1"></i>
                        {fmtDate ? fmtDate(entry.created_at) : new Date(entry.created_at).toLocaleString()}
                      </p>

                      <div className="flex items-center gap-2 flex-wrap text-xs mb-2">
                        <span className="px-2 py-1 rounded-lg bg-red-100 text-red-700 font-semibold line-through">
                          {entry.quantity_before}{unitLabel ? ` ${unitLabel}` : ''}
                        </span>
                        <i className="fa-solid fa-arrow-right text-[10px] "></i>
                        <span className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-700 font-bold">
                          {entry.quantity_after}{unitLabel ? ` ${unitLabel}` : ''}
                        </span>
                        <span className="px-2 py-1 rounded-lg bg-[var(--background-color)]
                                          font-bold">
                          +{entry.quantity_added}{unitLabel ? ` ${unitLabel}` : ''}
                        </span>
                        {afterLow && (
                          <span className="px-2 py-1 rounded-lg bg-amber-100 text-amber-700
                                           font-semibold text-[10px]">
                            <i className="fa-solid fa-triangle-exclamation mr-1"></i>
                            still low
                          </span>
                        )}
                      </div>

                      {(entry.unit_cost != null || entry.total_cost != null) && (
                        <div className="flex items-center gap-3 text-[11px] mb-2
                                        pt-2 border-t border-[var(--text-color)]">
                          {entry.unit_cost != null && (
                            <span>
                              <i className="fa-solid fa-tag mr-1 "></i>
                             Price/unit: <b>${fmtMoney(entry.unit_cost)}</b>
                            </span>
                          )}
                          {entry.total_cost != null && (
                            <span>
                              <i className="fa-solid fa-calculator mr-1 "></i>
                              Total: <b className="text-emerald-600 bg-green-200 p-1 rounded-xl">${fmtMoney(entry.total_cost)}</b>
                            </span>
                          )}
                        </div>
                      )}

                      {entry.note && (
                        <p className="text-[11px] italic  pt-2
                                      border-t border-[var(--text-color)]/10">
                          <i className="fa-solid fa-quote-left mr-1 "></i>
                          {entry.note}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>
    </ModalShell>
  );
}