import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import History_add_stationary from './History_add_stationary';
import { API_BASE_URL } from '../config/api';

// API
const API_BASE = API_BASE_URL;
const getToken = () => localStorage.getItem('token');

async function request(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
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

const stationaryApi = {
  list: (params = {}) => {
    const q = new URLSearchParams(
      Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null))
    ).toString();
    return request(`/api/stationary${q ? `?${q}` : ''}`);
  },
  getOne: (id) => request(`/api/stationary/${id}`),
  getHistory: (id) => request(`/api/stationary/${id}/history`),
  lookupBarcode: (code) => request(`/api/stationary/barcode/${encodeURIComponent(code)}`),
  create: (fd) => request('/api/stationary', { method: 'POST', body: fd }),
  update: (id, fd) => request(`/api/stationary/${id}`, { method: 'PUT', body: fd }),
  remove: (id) => request(`/api/stationary/${id}`, { method: 'DELETE' }),
};

const categoryApi = {
  list: (params = {}) => {
    const q = new URLSearchParams(
      Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null))
    ).toString();
    return request(`/api/categories${q ? `?${q}` : ''}`);
  },
};

const IMG_BASE = API_BASE_URL;
export function buildImageUrl(path) {
  if (!path) return null;
  const p = String(path).replace(/\\/g, '/');
  return `${IMG_BASE}${p.startsWith('/') ? p : `/${p}`}`;
}

// Helpers
function fixEAN13(code) {
  const digits = String(code).replace(/[^0-9]/g, '');
  if (digits.length === 12) {
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      const d = +digits[i];
      sum += i % 2 === 0 ? d : d * 3;
    }
    return digits + ((10 - (sum % 10)) % 10);
  }
  if (digits.length > 13) return digits.slice(0, 13);
  if (digits.length > 0 && digits.length < 13) return digits.padStart(13, '0');
  return digits;
}

function generateEAN13() {
  let digits = '';
  for (let i = 0; i < 12; i++) digits += Math.floor(Math.random() * 10);
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = +digits[i];
    sum += i % 2 === 0 ? d : d * 3;
  }
  const checksum = (10 - (sum % 10)) % 10;
  return digits + checksum;
}

function generateSKU() {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  const code = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `UME-${code.slice(0, 6)}-${code.slice(6)}`;
}

const emptyForm = {
  name: '', sku: '', description: '',
  unit: '', price_per_unit: '', quantity: '',
  category_id: '', barcode: '',
};

// Component
export default function Add_stationary() {
  // List
  const [stationary, setStationary] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(9);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Form
  const [formModal, setFormModal] = useState({ open: false, editId: null });
  const [form, setForm] = useState(emptyForm);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  // Modals
  const [detailModal, setDetailModal] = useState({ open: false, data: null });
  const [historyModal, setHistoryModal] = useState({ open: false, id: null, name: '' });
  const [confirmModal, setConfirmModal] = useState({ open: false, id: null, name: '', loading: false });
  const [alertModal, setAlertModal] = useState({ open: false, type: 'success', title: '', message: '' });

  const [catLoading, setCatLoading] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [catSearch, setCatSearch] = useState('');
  const catBoxRef = useRef(null);

  // Close dropdown on outside click
  useEffect(() => {
    if (!catOpen) return;
    const onDoc = (e) => {
      if (catBoxRef.current && !catBoxRef.current.contains(e.target)) {
        setCatOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [catOpen]);

  const filteredCategories = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(c => String(c.name).toLowerCase().includes(q));
  }, [categories, catSearch]);

  // Display name for current category_id
  const selectedCategoryName = useMemo(() => {
    const id = String(form.category_id ?? '');
    if (!id) return '';
    const found = categories.find(c => String(c.id) === id);
    return found ? found.name : '';
  }, [categories, form.category_id]);

  // ---- Data loading ----
  useEffect(() => { fetchStationary(); }, [page, limit, debouncedSearch]);
  useEffect(() => { fetchCategories(); }, []);

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const fetchStationary = async () => {
    setLoading(true);
    try {
      const res = await stationaryApi.list({ page, limit, search: debouncedSearch });
      setStationary(res.data || []);
      setTotal(res.pagination?.total || 0);
      setTotalPages(res.pagination?.totalPages || 1);
    } catch (e) { showAlert('error', 'Failed to load', e.message); }
    finally { setLoading(false); }
  };

  const fetchCategories = async () => {
    try {
      const res = await categoryApi.list({ page: 1, limit: 100 });
      setCategories(res.data || []);
    } catch { }
  };

  const showAlert = (type, title, message) =>
    setAlertModal({ open: true, type, title, message });

  // ---- Live total ----
  const computedTotal = useMemo(() => {
    const q = Number(form.quantity) || 0;
    const p = Number(form.price_per_unit) || 0;
    return +(q * p).toFixed(2);
  }, [form.quantity, form.price_per_unit]);

  // ---- Form ----
  const openCreate = () => {
    setForm({ ...emptyForm, sku: generateSKU() }); setFile(null); setPreview(null); setErrors({});
    setFormModal({ open: true, editId: null });
  };

  const openEdit = (s) => {
    setForm({
      name: s.name || '',
      sku: s.sku || '',
      unit: s.unit || '',
      description: s.description || '',
      price_per_unit: String(s.price_per_unit ?? '0'),
      quantity: String(s.quantity ?? '0'),
      category_id: s.category_id ? String(s.category_id) : '',
      barcode: s.barcode || '',
    });
    setFile(null);
    setPreview(s.image ? buildImageUrl(s.image) : null);
    setErrors({});
    setFormModal({ open: true, editId: s.id });
  };

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Required';
    else if (form.name.length > 150) e.name = 'Max 150';
    if (form.price_per_unit === '' || isNaN(Number(form.price_per_unit)) || Number(form.price_per_unit) < 0) e.price_per_unit = 'Must be ≥ 0';
    if (form.quantity === '' || isNaN(parseInt(form.quantity, 10)) || parseInt(form.quantity, 10) < 0) e.quantity = 'Must be ≥ 0';
    setErrors(e);
    return !Object.keys(e).length;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('name', form.name.trim());
      fd.append('unit', form.unit.trim());
      const sku = form.sku.trim() || (!formModal.editId ? generateSKU() : '');
      if (sku) fd.append('sku', sku);
      if (form.description) fd.append('description', form.description.trim());
      fd.append('price_per_unit', String(Number(form.price_per_unit)));
      fd.append('quantity', String(parseInt(form.quantity, 10)));
      if (form.category_id) fd.append('category_id', form.category_id);
      if (form.barcode) fd.append('barcode', form.barcode.trim());
      if (file) fd.append('image', file);

      if (formModal.editId) {
        await stationaryApi.update(formModal.editId, fd);
        setFormModal({ open: false, editId: null });
        showAlert('success', 'Updated', 'Item updated.');
      } else {
        const res = await stationaryApi.create(fd);
        setFormModal({ open: false, editId: null });
        showAlert('success', 'Created', `Item created. SKU: ${res.data?.sku || sku}. Barcode: ${res.data?.barcode || '(generated)'}`);
      }
      window.dispatchEvent(new Event('stock-alerts-updated'));
      fetchStationary();
    } catch (err) {
      showAlert('error', 'Failed', err.message);
    } finally { setSubmitting(false); }
  };

  const handleAutoGenerateBarcode = () => {
    const code = generateEAN13();
    setForm(f => ({ ...f, barcode: code }));
  };

  // ---- Delete / Details / History ----
  const askDelete = (s) => setConfirmModal({ open: true, id: s.id, name: s.name, loading: false });
  const doDelete = async () => {
    setConfirmModal(c => ({ ...c, loading: true }));
    try {
      await stationaryApi.remove(confirmModal.id);
      const nm = confirmModal.name;
      setConfirmModal({ open: false, id: null, name: '', loading: false });
      showAlert('success', 'Deleted', `Item "${nm}" deleted.`);
      window.dispatchEvent(new Event('stock-alerts-updated'));
      if (stationary.length === 1 && page > 1) setPage(p => p - 1);
      else fetchStationary();
    } catch (e) {
      setConfirmModal(c => ({ ...c, loading: false }));
      showAlert('error', 'Failed', e.message);
    }
  };
  const showDetails = async (s) => {
    try {
      const d = await stationaryApi.getOne(s.id);
      setDetailModal({ open: true, data: d.data || d });
    } catch (e) { showAlert('error', 'Failed', e.message); }
  };
  const showHistory = (s) => setHistoryModal({ open: true, id: s.id, name: s.name });

  // ---- Helpers ----
  const initials = (n) => (n || '?').trim().charAt(0).toUpperCase();
  const fmtDate = (v) => { if (!v) return '—'; const d = new Date(v); return isNaN(d) ? String(v) : d.toLocaleString(); };
  const fmtMoney = (v) => { const n = Number(v); return isNaN(n) ? '—' : n.toFixed(2); };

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
              <i className="fa-solid fa-box"></i>
            </span>
            <div>
              <p className="text-sm bg-[var(--background-color)] p-2 rounded-lg inline-block mt-1">{total} total</p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative">
              <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2"></i>
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by name, SKU or barcode..."
                className="pl-10 pr-4 py-2.5 rounded-xl border border-[var(--background-color)] bg-[var(--background-color)] w-full sm:w-72 transition focus:outline-none focus:ring-2 focus:ring-[var(--background-color)]"
              />
            </div>
            <button
              onClick={openCreate}
              className="px-4 py-2.5 bg-[var(--background-color)] rounded-xl font-medium cursor-pointer
                         flex items-center justify-center gap-2 shadow-lg hover:scale-105 active:scale-95 transition-transform"
            >
              <i className="fa-solid fa-plus"></i> New Item
            </button>
          </div>
        </div>

        {/* Card grid */}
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
        ) : stationary.length === 0 ? (
          <div className="bg-[var(--background-color)] rounded-2xl p-16 text-center shadow-sm">
            <i className="fa-solid fa-inbox text-5xl mb-4 block opacity-50"></i>
            <p className="font-medium text-lg">No items found</p>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
            {stationary.map((s, idx) => (
              <div
                key={s.id}
                className="group relative bg-[var(--background-color)] rounded-2xl shadow-sm hover:shadow-xl
                           transition-all duration-300 hover:-translate-y-1 overflow-hidden"
                style={{ animation: `fadeInCard 400ms ease-out ${idx * 40}ms both` }}
              >
                <div className="p-5">
                  <div className="flex items-center gap-3 mb-3">
                    <StationaryThumb image={s.image} name={s.name} initials={initials} />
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
                    <div className="rounded-lg bg-[var(--second-background-color)] px-2 py-1.5">
                      <p className="text-[9px]">Qty</p>
                      <p className={`font-bold ${s.quantity > 0 ? '' : 'text-red-500'}`}>
                        {s.quantity}{s.unit ? ` ${s.unit}` : ''}
                      </p>
                    </div>
                    <div className="rounded-lg bg-green-200 px-2 py-1.5">
                      <p className="text-[9px] text-emerald-600">Total</p>
                      <p className="font-bold text-emerald-600">${fmtMoney(s.total_price)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 pt-3 border-t border-[var(--text-color)]/10">
                    <button onClick={() => showDetails(s)}
                      className="flex-1 h-9 rounded-lg bg-[var(--second-background-color)] text-xs font-medium
                                 inline-flex items-center justify-center gap-1.5 hover:scale-105 cursor-pointer transition active:scale-95">
                      <i className="fa-solid fa-eye"></i> Details
                    </button>
                    <button onClick={() => showHistory(s)}
                      className="w-9 h-9 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-600
                                 inline-flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
                      title="History">
                      <i className="fa-solid fa-clock-rotate-left text-sm"></i>
                    </button>
                    <button onClick={() => openEdit(s)}
                      className="w-9 h-9 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-600
                                 inline-flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
                      title="Edit">
                      <i className="fa-solid fa-pen text-sm"></i>
                    </button>
                    <button onClick={() => askDelete(s)}
                      className="w-9 h-9 rounded-lg bg-red-50 hover:bg-red-100 text-red-600
                                 inline-flex items-center justify-center transition cursor-pointer hover:scale-110 active:scale-95"
                      title="Delete">
                      <i className="fa-solid fa-trash text-sm"></i>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {!loading && stationary.length > 0 && (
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
                className="w-8 h-8 rounded-lg border border-gray-200 bg-[var(--background-color)]
                           hover:bg-[var(--second-background-color)] disabled:opacity-40 disabled:cursor-not-allowed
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
                           hover:bg-[var(--second-background-color)] disabled:opacity-40 disabled:cursor-not-allowed
                           flex items-center justify-center transition">
                <i className="fa-solid fa-chevron-right text-xs"></i>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* FORM MODAL */}
      <ModalShell
        open={formModal.open}
        onClose={() => !submitting && setFormModal({ open: false, editId: null })}
        size="lg"
        fitScreen
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-3 shrink-0 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)]">
          <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[var(--background-color)] flex items-center justify-center">
              <i className={`fa-solid ${formModal.editId ? 'fa-box-open' : 'fa-plus'}`}></i>
            </span>
            {formModal.editId ? 'Edit Item' : 'Create Item'}
          </h2>
          <button
            onClick={() => !submitting && setFormModal({ open: false, editId: null })}
            className="w-8 h-8 rounded-lg hover:bg-[var(--background-color)] flex items-center justify-center transition">
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 bg-[var(--background-color)] rounded-b-2xl">
          <div className="overflow-y-auto px-5 sm:px-6 py-4 flex-1">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

              {/* image */}
              <div className="md:col-span-2 flex items-center gap-4">
                <div className="relative">
                  <div className="w-20 h-20 rounded-xl bg-[var(--second-background-color)] overflow-hidden flex items-center justify-center">
                    {preview ? <img src={preview} alt="preview" className="w-full h-full object-cover" />
                      : <i className="fa-solid fa-image text-2xl opacity-50"></i>}
                  </div>
                  {preview && (
                    <button type="button" onClick={() => { setFile(null); setPreview(null); }}
                      className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-red-500 text-white text-xs
                                 flex items-center justify-center shadow hover:bg-red-600">
                      <i className="fa-solid fa-xmark"></i>
                    </button>
                  )}
                </div>
                <label className="cursor-pointer px-4 py-2 bg-[var(--second-background-color)] rounded-lg text-sm
                                  font-medium transition hover:scale-105 active:scale-95">
                  <i className="fa-solid fa-upload mr-2"></i>Upload Image
                  <input type="file" accept="image/*" className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) { setFile(f); setPreview(URL.createObjectURL(f)); }
                    }} />
                </label>
              </div>

              <Field error={errors.name}>
                <label>Name</label>
                <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                  className={input(errors.name)} placeholder="e.g. A4 Notebook" maxLength={150} />
              </Field>

              <Field>
                <label>Barcode <span className="text-xs  ml-1">(auto or type)</span></label>
                <div className="flex gap-2">
                  <input value={form.barcode} onChange={e => setForm({ ...form, barcode: e.target.value })}
                    className={input()} placeholder="Type or generate" />
                  <button type="button"
                    onClick={handleAutoGenerateBarcode}
                    className="px-3 rounded-lg bg-[var(--second-background-color)] hover:scale-105 active:scale-95
                               transition flex items-center justify-center shrink-0"
                    title="Auto-generate barcode">
                    <i className="fa-solid fa-dice"></i>
                  </button>
                </div>
                {form.barcode && (
                  <div className="mt-2 p-2 bg-white rounded-lg border border-[var(--second-background-color)]">
                    <BarcodePreview value={form.barcode} />
                  </div>
                )}
              </Field>

              <Field>
                <label>SKU <span className="text-xs ml-1">(auto-generated)</span></label>
                <input value={form.sku} onChange={e => setForm({ ...form, sku: e.target.value })}
                  className={input()} placeholder="UME-123ABC-456DEF" />
              </Field>

              <Field>
                <label>Category</label>
                <div className="relative" ref={catBoxRef}>
                  {/* Trigger / search input */}
                  <div
                    className={`${input()} flex items-center gap-2 cursor-text`}
                    onClick={() => setCatOpen(true)}
                  >
                    <i className="fa-solid fa-tag text-xs opacity-60"></i>
                    <input
                      value={catOpen ? catSearch : selectedCategoryName}
                      onChange={(e) => {
                        setCatSearch(e.target.value);
                        if (!catOpen) setCatOpen(true);
                      }}
                      onFocus={() => setCatOpen(true)}
                      placeholder={selectedCategoryName || 'Search category...'}
                      className="flex-1 bg-transparent outline-none text-sm min-w-0"
                    />
                    {form.category_id && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setForm({ ...form, category_id: '' });
                          setCatSearch('');
                        }}
                        className="w-5 h-5 rounded-full hover:bg-black/10 flex items-center justify-center shrink-0"
                        title="Clear"
                      >
                        <i className="fa-solid fa-xmark text-[10px]"></i>
                      </button>
                    )}
                    <i className={`fa-solid fa-chevron-down text-[10px] opacity-60 transition-transform ${catOpen ? 'rotate-180' : ''}`}></i>
                  </div>

                  {/* Dropdown */}
                  {catOpen && (
                    <div className="absolute z-30 left-0 right-0 mt-1 bg-[var(--second-background-color)] rounded-lg shadow-2xl
                      max-h-56 overflow-y-auto hide-scrollbar animate-[popIn_150ms_ease-out]">
                      {catLoading ? (
                        <div className="px-3 py-3 text-xs flex items-center gap-2">
                          <i className="fa-solid fa-spinner fa-spin"></i> Loading categories…
                        </div>
                      ) : filteredCategories.length === 0 ? (
                        <div className="px-3 py-3 text-xs">
                          {categories.length === 0
                            ? 'No categories yet. Create one first.'
                            : 'No matches.'}
                        </div>
                      ) : (
                        filteredCategories.map(c => {
                          const selected = String(form.category_id) === String(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setForm({ ...form, category_id: c.id });
                                setCatSearch('');
                                setCatOpen(false);
                              }}
                              className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2
                            hover:scale-105 transition
                            ${selected ? 'bg-[var(--second-background-color)] font-medium' : ''}`}
                            >
                              <span className="truncate flex items-center gap-2">
                                <i className="fa-solid fa-tag text-xs"></i>
                                {c.name}
                              </span>
                              {selected && <i className="fa-solid fa-check text-xs"></i>}
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </Field>

              <Field error={errors.price_per_unit}>
                <label>Price per unit ($)</label>
                <input type="number" step="0.01" min="0"
                  value={form.price_per_unit}
                  onChange={e => setForm({ ...form, price_per_unit: e.target.value })}
                  className={input(errors.price_per_unit)} />
              </Field>

              <Field error={errors.quantity}>
                <label>Quantity</label>
                <input type="number" min="0"
                  value={form.quantity}
                  onChange={e => setForm({ ...form, quantity: e.target.value })}
                  className={input(errors.quantity)} />
              </Field>

              <Field>
                <label>Unit</label>
                <input type="text" value={form.unit}
                  onChange={e => setForm({ ...form, unit: e.target.value })}
                  className={input()} placeholder="ឧ. កេស, ដើម, ដុំ" maxLength={50} />
              </Field>

              <div className="md:col-span-2">
                <div className="rounded-xl bg-[var(--second-background-color)] p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase ">
                      <i className="fa-solid fa-calculator mr-1"></i>Auto Total Price
                    </p>
                    <p className="text-[11px]  mt-1">
                      {form.quantity || 0} units × ${fmtMoney(form.price_per_unit || 0)} per unit
                    </p>
                  </div>
                  <p className="text-2xl font-bold text-emerald-600 bg-green-200 p-2 rounded-xl">${fmtMoney(computedTotal)}</p>
                </div>
              </div>

              <Field className="md:col-span-2">
                <label>Description</label>
                <textarea rows="3" value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                  className={input()} placeholder="Optional" />
              </Field>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 px-5 sm:px-6 py-3 bg-[var(--background-color)] shrink-0">
            <button type="button"
              onClick={() => !submitting && setFormModal({ open: false, editId: null })}
              className="px-4 py-2 rounded-lg hover:bg-[var(--second-background-color)] cursor-pointer font-medium transition hover:scale-105 active:scale-95">
              Cancel
            </button>
            <button type="submit" disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[var(--second-background-color)] font-medium
                         disabled:opacity-50 flex items-center gap-2 cursor-pointer shadow-lg
                         transition hover:scale-105 active:scale-95">
              {submitting && <i className="fa-solid fa-spinner fa-spin"></i>}
              {formModal.editId ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* DETAIL MODAL */}
      <ModalShell open={detailModal.open} onClose={() => setDetailModal({ open: false, data: null })} size="md">
        {detailModal.data && (
          <>
            <div className="relative px-6 pt-6 pb-4 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)] rounded-t-2xl">
              <button onClick={() => setDetailModal({ open: false, data: null })}
                className="absolute top-4 right-4 w-8 h-8 rounded-lg text-white/80 hover:text-white hover:bg-white/20
                           transition flex items-center justify-center">
                <i className="fa-solid fa-xmark"></i>
              </button>
              <div className="flex items-center gap-4">
                <StationaryThumb image={detailModal.data.image} name={detailModal.data.name} initials={initials} big />
                <div className="min-w-0">
                  <h3 className="text-lg font-bold truncate">{detailModal.data.name}</h3>
                  <p className="text-xs"><i className="fa-solid fa-barcode mr-1"></i>{detailModal.data.barcode}</p>
                  <p className="text-xs">{detailModal.data.category_name || 'Uncategorized'}</p>
                </div>
              </div>
            </div>
            <div className="p-6 grid grid-cols-2 gap-4 text-sm bg-[var(--background-color)]">
              <InfoBox label="Price/unit" icon="fa-tag" value={`$${fmtMoney(detailModal.data.price_per_unit)}`} />
              <InfoBox label="Quantity" icon="fa-cubes"
                value={`${detailModal.data.quantity}${detailModal.data.unit ? ` ${detailModal.data.unit}` : ''}`} />
              <div className="col-span-2">
                <InfoBox label="Total price" icon="fa-calculator" value={`$${fmtMoney(detailModal.data.total_price)}`} highlight />
              </div>

              <div className="col-span-2">
                <div className="text-xs uppercase tracking-wide mb-1">
                  <i className="fa-solid fa-barcode mr-1"></i>Barcode
                </div>
                <div className="bg-white rounded-lg p-3 border border-[var(--second-background-color)]">
                  <BarcodePreview value={detailModal.data.barcode} />
                </div>
              </div>

              <div className="col-span-2">
                <div className="text-xs uppercase tracking-wide mb-1">
                  <i className="fa-solid fa-align-left mr-1"></i>Description
                </div>
                <div className="font-medium break-words">{detailModal.data.description || '—'}</div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide mb-1">
                  <i className="fa-solid fa-user mr-1"></i>Created by
                </div>
                <div className="flex items-center gap-2 font-medium">
                  <Avatar imagePath={detailModal.data.created_by_image}
                    name={detailModal.data.created_by_name || detailModal.data.created_by_username}
                    initials={initials} size="w-8 h-8 rounded-full text-xs" />
                  <span className="truncate">{detailModal.data.created_by_name || detailModal.data.created_by_username || '—'}</span>
                </div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide mb-1">
                  <i className="fa-solid fa-user-pen mr-1"></i>Last updated by
                </div>
                <div className="flex items-center gap-2 font-medium">
                  <Avatar imagePath={detailModal.data.updated_by_image}
                    name={detailModal.data.updated_by_name}
                    initials={initials} size="w-8 h-8 rounded-full text-xs" />
                  <span className="truncate">{detailModal.data.updated_by_name || '—'}</span>
                </div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide mb-1">
                  <i className="fa-solid fa-calendar-plus mr-1"></i>Created at
                </div>
                <div className="font-medium">{fmtDate(detailModal.data.created_at)}</div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide mb-1">
                  <i className="fa-solid fa-calendar-check mr-1"></i>Updated at
                </div>
                <div className="font-medium">{fmtDate(detailModal.data.updated_at)}</div>
              </div>
            </div>
          </>
        )}
      </ModalShell>

      {/* HISTORY */}
      <History_add_stationary
        open={historyModal.open}
        stationaryId={historyModal.id}
        stationaryName={historyModal.name}
        onClose={() => setHistoryModal({ open: false, id: null, name: '' })}
        ModalShell={ModalShell}
        fmtDate={fmtDate}
        initials={initials}
      />

      {/* DELETE CONFIRM */}
      <ModalShell
        open={confirmModal.open}
        onClose={() => !confirmModal.loading && setConfirmModal({ open: false, id: null, name: '', loading: false })}
        size="sm" hideClose>
        <div className="p-6 text-center bg-[var(--background-color)] rounded-2xl">
          <div className="mx-auto w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mb-4">
            <i className="fa-solid fa-triangle-exclamation text-red-500 text-2xl"></i>
          </div>
          <h3 className="text-lg font-bold">Delete Item?</h3>
          <p className="text-sm mt-2">
            Are you sure you want to delete <span className="font-bold">{confirmModal.name}</span>?
          </p>
          <div className="flex gap-2 mt-6">
            <button onClick={() => setConfirmModal({ open: false, id: null, name: '', loading: false })}
              disabled={confirmModal.loading}
              className="flex-1 py-2.5 hover:bg-[var(--second-background-color)] rounded-lg cursor-pointer text-sm transition hover:scale-105 active:scale-95">
              Cancel
            </button>
            <button onClick={doDelete} disabled={confirmModal.loading}
              className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 hover:scale-105 active:scale-95 text-white rounded-lg cursor-pointer
                         font-medium text-sm disabled:opacity-50 flex items-center justify-center gap-2 transition">
              {confirmModal.loading && <i className="fa-solid fa-spinner fa-spin"></i>}
              Delete
            </button>
          </div>
        </div>
      </ModalShell>

      {/* ALERT */}
      <ModalShell open={alertModal.open} onClose={() => setAlertModal({ ...alertModal, open: false })} size="sm" hideClose>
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

//===== Barcode preview =====
function BarcodePreview({ value }) {
  const svgRef = useRef(null);
  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, String(value), {
        format: 'CODE128',
        lineColor: '#111827',
        width: 2,
        height: 48,
        displayValue: true,
        fontSize: 14,
        margin: 4,
      });
    } catch { }
  }, [value]);

  if (!value) return null;
  return (
    <div className="flex flex-col items-center">
      <svg ref={svgRef} className="max-w-full" />
      <button
        type="button"
        onClick={() => {
          if (!svgRef.current) return;
          const xml = new XMLSerializer().serializeToString(svgRef.current);
          const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `barcode_${value}.svg`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }}
        className="mt-2 text-[11px] text-blue-600 hover:text-blue-800"
      >
        <i className="fa-solid fa-download mr-1"></i>Download barcode
      </button>
    </div>
  );
}

//===== Sub-components =====
function StationaryThumb({ image, name, initials, big = false, size }) {
  const [failed, setFailed] = useState(false);
  const url = buildImageUrl(image);
  const s = size || (big ? 'w-20 h-20' : 'w-16 h-16');
  if (url && !failed) {
    return (
      <div className={`${s} rounded-xl overflow-hidden bg-[var(--second-background-color)] shrink-0`}>
        <img src={url} alt={name} className="w-full h-full object-cover" onError={() => setFailed(true)} />
      </div>
    );
  }
  return (
    <div className={`${s} rounded-xl bg-[var(--second-background-color)] flex items-center justify-center text-lg font-bold shrink-0`}>
      {initials ? initials(name) : (name || '?').charAt(0).toUpperCase()}
    </div>
  );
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
        <div className={`${size} bg-[var(--second-background-color)] flex items-center justify-center font-bold`}>
          {initials ? initials(name) : (name || '?').charAt(0).toUpperCase()}
        </div>
      )}
    </div>
  );
}

function InfoBox({ label, icon, value, highlight = false }) {
  return (
    <div className={`rounded-lg p-3 ${highlight ? 'bg-emerald-100 text-emerald-700' : 'bg-[var(--second-background-color)]'}`}>
      <div className="text-[10px] uppercase mb-1">
        <i className={`fa-solid ${icon} mr-1`}></i>{label}
      </div>
      <div className="font-bold text-lg">{value}</div>
    </div>
  );
}

function Field({ label, children, error, className = '' }) {
  return (
    <div className={className}>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      {children}
      {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
    </div>
  );
}

function ModalShell({ open, onClose, children, size = 'md', hideClose = false, fitScreen = false }) {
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

const input = (err) =>
  `w-full px-3 py-2.5 rounded-lg border ${err ? 'border-red-400 ring-2 ring-red-100' : 'border-none'}
   bg-[var(--second-background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--second-background-color)]
   focus:border-transparent text-sm transition`;