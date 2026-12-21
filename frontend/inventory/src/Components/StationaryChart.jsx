import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  if (!res.ok || json.success === false) throw new Error(json.message || 'Failed');
  return json;
}

function buildImageUrl(path) {
  if (!path) return null;
  const p = String(path).replace(/\\/g, '/');
  return `${API_BASE}${p.startsWith('/') ? p : `/${p}`}`;
}

export default function StationaryChart() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pulse, setPulse] = useState(false);
  const firstLoad = useRef(true);

  const fetchItems = useCallback(async () => {
    try {
      const res = await request('/api/stationary?page=1&limit=100');
      setItems(res.data || []);
      setError('');
      if (!firstLoad.current) {
        setPulse(true);
        setTimeout(() => setPulse(false), 700);
      }
      firstLoad.current = false;
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  useEffect(() => {
    const onChange = () => fetchItems();
    window.addEventListener('stock-alerts-updated', onChange);
    return () => window.removeEventListener('stock-alerts-updated', onChange);
  }, [fetchItems]);

  const totals = useMemo(() => ({
    count: items.length,
    totalPrice: items.reduce((a, s) => a + Number(s.total_price || 0), 0),
  }), [items]);

  const fmtMoney = (v) =>
    `$${Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

  if (loading) {
    return (
      <div className="min-h-screen rounded-xl p-4 md:p-8 bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)]">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 h-[560px] rounded-2xl bg-[var(--background-color)] shadow-sm animate-pulse" />
          <div className="space-y-3">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-28 rounded-2xl bg-[var(--background-color)] shadow-sm animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[200px] rounded-2xl bg-[var(--background-color)] shadow-sm p-6 text-center sc-fade-in">
        <i className="fa-solid fa-triangle-exclamation text-2xl text-red-500 mb-2 block" />
        <span className="text-sm">{error}</span>
      </div>
    );
  }

  return (
    <div className="h-auto rounded-xl p-4 md:p-8 text-[var(--text-color)]
                    bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)]">
      <style>{`
        /* ===== Dropdown animation ===== */
        @keyframes scDropDown {
          0% {
            opacity: 0;
            transform: translateY(-28px) scaleY(0.6);
            max-height: 0;
          }
          55% {
            opacity: 1;
            transform: translateY(4px) scaleY(1.02);
            max-height: 120px;
          }
          100% {
            opacity: 1;
            transform: translateY(0) scaleY(1);
            max-height: 120px;
          }
        }
        @keyframes scFadeUp {
          0% { opacity: 0; transform: translateY(16px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes scFadeIn {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes scSlideInLeft {
          0% { opacity: 0; transform: translateX(-24px); }
          100% { opacity: 1; transform: translateX(0); }
        }
        @keyframes scSlideInRight {
          0% { opacity: 0; transform: translateX(24px); }
          100% { opacity: 1; transform: translateX(0); }
        }
        @keyframes scPop {
          0% { opacity: 0; transform: scale(0.85); }
          60% { opacity: 1; transform: scale(1.04); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes scFloat {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-4px); }
        }
        @keyframes scIconWiggle {
          0%, 100% { transform: rotate(0deg); }
          25% { transform: rotate(-8deg); }
          75% { transform: rotate(8deg); }
        }
        @keyframes scPulseRing {
          0% { box-shadow: 0 0 0 0 rgba(16,185,129,0.45); }
          70% { box-shadow: 0 0 0 12px rgba(16,185,129,0); }
          100% { box-shadow: 0 0 0 0 rgba(16,185,129,0); }
        }
        @keyframes scValueTick {
          0% { transform: translateY(6px); opacity: 0.4; }
          100% { transform: translateY(0); opacity: 1; }
        }

        .sc-dropdown-row {
          animation: scDropDown 0.55s cubic-bezier(0.22, 1, 0.36, 1) both;
          transform-origin: top center;
          overflow: hidden;
          will-change: transform, opacity, max-height;
        }
        .sc-fade-up { animation: scFadeUp 0.55s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .sc-fade-in { animation: scFadeIn 0.5s ease both; }
        .sc-slide-left { animation: scSlideInLeft 0.55s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .sc-slide-right { animation: scSlideInRight 0.55s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .sc-pop { animation: scPop 0.5s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .sc-row-hover {
          transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1),
                      background-color 0.25s ease;
        }
        .sc-row-hover:hover {
          transform: translateX(4px);
        }
        .sc-thumb-hover {
          transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1),
                      box-shadow 0.35s ease;
        }
        .sc-row-hover:hover .sc-thumb-hover {
          transform: scale(1.08) rotate(-2deg);
        }
        .sc-icon-hover {
          transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .sc-kpi:hover .sc-icon-hover {
          animation: scIconWiggle 0.6s ease;
        }
        .sc-kpi {
          transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1),
                      box-shadow 0.35s ease;
        }
        .sc-kpi:hover {
          transform: translateY(-4px) scale(1.015);
        }
        .sc-pulse-ring {
          animation: scPulseRing 0.9s ease-out;
        }
        .sc-value-tick {
          animation: scValueTick 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .sc-float {
          animation: scFloat 3.2s ease-in-out infinite;
        }

        @media (prefers-reduced-motion: reduce) {
          .sc-dropdown-row, .sc-fade-up, .sc-fade-in, .sc-slide-left,
          .sc-slide-right, .sc-pop, .sc-pulse-ring, .sc-value-tick,
          .sc-float, .sc-icon-hover, .sc-row-hover, .sc-thumb-hover, .sc-kpi {
            animation: none !important;
            transition: none !important;
          }
        }
      `}</style>

      <div className="max-w-7xl mx-auto">

        {/* Header */}
        <div className="flex items-center gap-3 mb-5 sc-fade-up">
          <span className="p-3 rounded-xl bg-[var(--background-color)] flex items-center justify-center shadow-lg sc-pop">
            <i className="fa-solid fa-list sc-icon-hover"></i>
          </span>
          <div>
            <h2 className="font-bold text-lg">Items</h2>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

          {/* LEFT — scrollable simple list with images */}
          <div className="lg:col-span-2 rounded-2xl bg-[var(--background-color)] shadow-sm flex flex-col overflow-auto max-h-100 sc-slide-left">
            <div className="grid grid-cols-12 gap-2 px-5 py-2 text-sm sc-fade-in">
              <span className="col-span-5">Name</span>
              <span className="col-span-2 ">Qty</span>
              <span className="col-span-2 ">Price/unit</span>
              <span className="col-span-3 ">Total</span>
            </div>

            <div className="overflow-y-auto flex-1 max-h-[560px] hide-scrollbar">
              {items.length === 0 ? (
                <div className="p-16 text-center sc-fade-in">
                  <i className="fa-solid fa-inbox text-4xl mb-3 block sc-float" />
                  <span className="text-sm ">No items</span>
                </div>
              ) : (
                <ul className="divide-y divide-[var(--text-color)]/5">
                  {items.map((s, idx) => (
                    <li
                      key={s.id}
                      className="grid grid-cols-12 gap-2 px-5 py-3 items-center sc-row-hover sc-dropdown-row"
                      style={{ animationDelay: `${Math.min(idx * 60, 900)}ms` }}
                    >
                      <div className="col-span-5 flex items-center gap-3 min-w-0">
                        <ItemThumb image={s.image} name={s.name} />
                        <span className="block font-medium text-sm">{s.name}</span>
                      </div>
                      <div className="col-span-2  text-sm">
                        <span>{s.quantity}{s.unit ? ` ${s.unit}` : ''}</span>
                      </div>
                      <div className="col-span-2  text-sm font-medium">
                        <span>{fmtMoney(s.price_per_unit)}</span>
                      </div>
                      <div className="col-span-3 ">
                        <span className="inline-block px-2 py-1 rounded-lg bg-emerald-100 text-emerald-700 font-bold text-sm">
                          {fmtMoney(s.total_price)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* RIGHT — two totals cards */}
          <div className={`space-y-3 transition-transform duration-300 sc-slide-right ${pulse ? 'scale-[1.01]' : ''}`}>
            <KpiCard icon="fa-boxes-stacked" label="Total items" value={totals.count.toLocaleString()} color="#6366f1" pulse={pulse} />
            <KpiCard icon="fa-sack-dollar" label="Total price (all items)" value={fmtMoney(totals.totalPrice)} color="#10b981" pulse={pulse} highlight />
          </div>
        </div>
      </div>
    </div>
  );
}

// ---- Item thumbnail with fallback to first letter ----
function ItemThumb({ image, name }) {
  const [failed, setFailed] = useState(false);
  const url = buildImageUrl(image);
  if (url && !failed) {
    return (
      <div className="w-10 h-10 rounded-lg overflow-hidden bg-[var(--second-background-color)] shrink-0 shadow-sm sc-thumb-hover">
        <img src={url} alt={name || ''} className="w-full h-full object-cover" onError={() => setFailed(true)} />
      </div>
    );
  }
  return (
    <div className="w-10 h-10 rounded-lg bg-[var(--second-background-color)] flex items-center justify-center
                    text-sm font-bold shrink-0 shadow-sm sc-thumb-hover">
      <span>{(name || '?').trim().charAt(0).toUpperCase()}</span>
    </div>
  );
}

// ---- KPI Card ----
function KpiCard({ icon, label, value, color, pulse, highlight = false }) {
  return (
    <div
      className={`rounded-2xl bg-[var(--background-color)] shadow-sm p-4 flex items-center gap-3
                  transition-all duration-300 hover:shadow-xl hover:-translate-y-1
                  sc-kpi sc-fade-up
                  ${pulse ? 'sc-pulse-ring' : ''}
                  ${highlight ? '' : ''}`}
    >
      <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 sc-icon-hover"
        style={{ background: `${color}`, color }}>
        <i className={`fa-solid text-white ${icon}`} />
      </div>
      <div className="min-w-0">
        <span className="block text-[10px]">{label}</span>
        <span className={`block font-bold text-lg ${pulse ? 'sc-value-tick' : ''}`}>{value}</span>
      </div>
    </div>
  );
}