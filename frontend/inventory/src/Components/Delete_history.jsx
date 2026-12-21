import { useEffect, useMemo, useState } from 'react';
import { API_BASE_URL } from '../config/api';

const PAGE_SIZES = [6, 9, 12, 24];

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown date' : date.toLocaleString();
}

function formatDetails(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2);
}

function initials(name) {
  const words = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((word) => word[0]).join('').toUpperCase() || '?';
}

function buildImageUrl(path) {
  if (!path) return null;
  const normalizedPath = String(path).replace(/\\/g, '/');
  return `${API_BASE_URL}${normalizedPath.startsWith('/') ? normalizedPath : `/${normalizedPath}`}`;
}

function ProfileAvatar({ image, name }) {
  const [failed, setFailed] = useState(false);
  const imageUrl = buildImageUrl(image);

  if (imageUrl && !failed) {
    return (
      <img
        src={imageUrl}
        alt={`${name} profile`}
        onError={() => setFailed(true)}
        className="w-12 h-12 rounded-full object-cover border-2 border-white shadow-md shrink-0"
      />
    );
  }

  return (
    <div className="w-12 h-12 rounded-full bg-[var(--second-background-color)] flex items-center justify-center text-sm font-bold shadow-md shrink-0">
      {initials(name)}
    </div>
  );
}

export default function Delete_history() {
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(9);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function loadHistory() {
      setLoading(true);
      setError('');
      try {
        const token = localStorage.getItem('token');
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
          search: debouncedSearch.trim(),
        });
        const response = await fetch(`${API_BASE_URL}/api/delete-history?${params}`, {
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          signal: controller.signal,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.success === false) {
          throw new Error(result.message || `Request failed (${response.status})`);
        }

        if (!cancelled) {
          setHistory(Array.isArray(result.data) ? result.data : []);
          setTotal(Number(result.pagination?.total) || 0);
        }
      } catch (loadError) {
        if (!cancelled && loadError.name !== 'AbortError') {
          setError(loadError.message || 'Unable to load deletion history.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadHistory();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [page, limit, debouncedSearch]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 350);
    return () => clearTimeout(timeout);
  }, [search]);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const pageNumbers = useMemo(() => {
    const max = 5;
    let start = Math.max(1, page - Math.floor(max / 2));
    let end = Math.min(totalPages, start + max - 1);
    start = Math.max(1, end - max + 1);
    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  }, [page, totalPages]);

  return (
    <div className="min-h-screen rounded-xl p-4 md:p-8 text-[var(--text-color)] bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)]">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <span className="p-3 rounded-xl bg-[var(--background-color)] flex items-center justify-center shadow-lg">
              <i className="fa-solid fa-clock-rotate-left" />
            </span>
            <div>
              <h1 className="text-xl font-bold">Deletion History</h1>
              <p className="text-sm opacity-70">Review who deleted each item and when.</p>
            </div>
            <p className="text-sm bg-[var(--background-color)] p-2 rounded-lg">{total} total</p>
          </div>

          <label className="relative w-full sm:w-72">
            <span className="sr-only">Search deletion history</span>
            <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search user or item..."
              className="pl-10 pr-4 py-2.5 rounded-xl border border-[var(--background-color)] bg-[var(--background-color)] w-full transition focus:outline-none focus:ring-2 focus:ring-[var(--background-color)]"
            />
          </label>
        </div>

        {error ? (
          <div role="alert" className="bg-red-50 text-red-700 rounded-2xl p-5 shadow-sm">
            <i className="fa-solid fa-circle-exclamation mr-2" />
            {error}
          </div>
        ) : loading ? (
          <div role="status" className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="bg-[var(--background-color)] rounded-2xl p-5 shadow-sm animate-pulse">
                <div className="h-4 bg-[var(--second-background-color)] rounded w-3/4 mb-2" />
                <div className="h-3 bg-[var(--second-background-color)] rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : history.length === 0 ? (
          <div className="bg-[var(--background-color)] rounded-2xl p-16 text-center shadow-sm">
            <i className="fa-solid fa-inbox text-5xl mb-4 block opacity-50" />
            <p className="font-medium text-lg">
              {search ? 'No matching deletions found' : 'No deletion records found'}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
              {history.map((entry, index) => {
                const actorName = entry.actor_name || entry.actor_username || 'Unknown user';
                return (
                  <article
                    key={entry.id}
                    className="group relative bg-[var(--background-color)] rounded-2xl shadow-sm hover:shadow-xl transition-all duration-300 hover:-translate-y-1 overflow-hidden"
                    style={{ animation: `fadeInCard 400ms ease-out ${index * 40}ms both` }}
                  >
                    <div className="p-5">
                      <div className="flex items-start gap-3 mb-3">
                        <ProfileAvatar image={entry.actor_image} name={actorName} />
                        <div className="min-w-0 flex-1">
                          <h2 className="font-bold break-words">{entry.item_name || 'Unnamed item'}</h2>
                          <p className="text-[11px] mt-0.5">{entry.item_type || 'Item'}</p>
                          <p className="text-[11px] mt-0.5">
                            <i className="fa-solid fa-user mr-1" />
                            {actorName}{entry.actor_username ? ` (@${entry.actor_username})` : ''}
                          </p>
                        </div>
                        <span className="w-9 h-9 rounded-lg bg-red-50 text-red-600 inline-flex items-center justify-center shrink-0">
                          <i className="fa-solid fa-trash" aria-hidden="true" />
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 mb-3 text-[11px]">
                        <div className="rounded-lg bg-[var(--second-background-color)] px-2 py-1.5">
                          <p className="text-[9px]">Item ID</p>
                          <p className="font-bold break-all">{entry.item_id ?? '—'}</p>
                        </div>
                        <div className="rounded-lg bg-red-100 px-2 py-1.5">
                          <p className="text-[9px] text-red-600">Action</p>
                          <p className="font-bold text-red-600">Deleted</p>
                        </div>
                      </div>

                      <p className="text-[11px] mb-3">
                        <i className="fa-regular fa-clock mr-1" />
                        {formatDate(entry.deleted_at)}
                      </p>

                      {entry.details && (
                        <details className="border-t border-[var(--text-color)]/10 pt-3">
                          <summary className="cursor-pointer text-xs font-medium hover:opacity-70">
                            View deleted item details
                          </summary>
                          <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[var(--second-background-color)] p-3 text-[10px]">
                            {formatDetails(entry.details)}
                          </pre>
                        </details>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-6 px-2 bg-[var(--background-color)] py-3 rounded-xl shadow-sm">
              <div className="text-xs">
                Showing <span>{total === 0 ? 0 : (page - 1) * limit + 1}</span> –{' '}
                <span>{Math.min(page * limit, total)}</span> of <span>{total}</span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={limit}
                  onChange={(event) => {
                    setLimit(Number(event.target.value));
                    setPage(1);
                  }}
                  aria-label="Items per page"
                  className="text-xs px-2 py-1.5 rounded-lg bg-[var(--second-background-color)] cursor-pointer focus:outline-none"
                >
                  {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} / page</option>)}
                </select>
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page <= 1}
                  aria-label="Previous page"
                  className="w-8 h-8 rounded-lg border border-gray-200 bg-[var(--background-color)] hover:bg-[var(--second-background-color)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition"
                >
                  <i className="fa-solid fa-chevron-left text-xs" />
                </button>
                {pageNumbers.map((number) => (
                  <button
                    key={number}
                    type="button"
                    onClick={() => setPage(number)}
                    aria-current={number === page ? 'page' : undefined}
                    className={`w-8 h-8 rounded-lg text-xs transition ${number === page
                      ? 'bg-[var(--second-background-color)] shadow-lg'
                      : 'border border-gray-200 bg-[var(--background-color)] hover:bg-[var(--second-background-color)]'}`}
                  >
                    {number}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  disabled={page >= totalPages}
                  aria-label="Next page"
                  className="w-8 h-8 rounded-lg border border-gray-200 bg-[var(--background-color)] hover:bg-[var(--second-background-color)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition"
                >
                  <i className="fa-solid fa-chevron-right text-xs" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
      <style>{`
        @keyframes fadeInCard {
          from { opacity: 0; transform: translateY(10px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>
    </div>
  );
}
