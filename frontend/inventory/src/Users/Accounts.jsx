import React, { useEffect, useMemo, useRef, useState } from 'react';
import api from '../Api/api.jsx';
import { API_BASE_URL } from '../config/api';

const IMG_BASE = API_BASE_URL;
const ROLES = ['admin', 'manager', 'staff'];

const emptyForm = {
  username: '', password: '', email: '', fullname: '',
  date_of_birth: '', address: '', phone_number: '',
  role: 'staff', department: '', department_id: '', position: '', is_active: true,
};

export default function Admin_accounts() {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [source, setSource] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(9);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [formModal, setFormModal] = useState({ open: false, editId: null });
  const [form, setForm] = useState(emptyForm);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [qrRefreshing, setQrRefreshing] = useState(false);

  const [qrModal, setQrModal] = useState({ open: false, img: null, name: '' });
  const [detailModal, setDetailModal] = useState({ open: false, data: null });
  const [confirmModal, setConfirmModal] = useState({ open: false, id: null, name: '', loading: false });
  const [alertModal, setAlertModal] = useState({ open: false, type: 'success', title: '', message: '' });

  // ---- Departments (searchable select) ----
  const [departments, setDepartments] = useState([]);
  const [deptLoading, setDeptLoading] = useState(false);
  const [deptOpen, setDeptOpen] = useState(false);
  const [deptSearch, setDeptSearch] = useState('');
  const deptBoxRef = useRef(null);

  useEffect(() => { fetchAccounts(); /* eslint-disable-next-line */ }, [page, limit, debouncedSearch]);

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  // Fetch departments once
  useEffect(() => {
    let cancel = false;
    (async () => {
      setDeptLoading(true);
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${API_BASE_URL}/api/departments?limit=100`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const json = await res.json().catch(() => ({}));
        if (!cancel && json.success !== false) {
          setDepartments(json.data || []);
        }
      } catch (e) {
        // silent — field still usable
      } finally {
        if (!cancel) setDeptLoading(false);
      }
    })();
    return () => { cancel = true; };
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    if (!deptOpen) return;
    const onDoc = (e) => {
      if (deptBoxRef.current && !deptBoxRef.current.contains(e.target)) {
        setDeptOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [deptOpen]);

  const filteredDepartments = useMemo(() => {
    const q = deptSearch.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter(d => String(d.name).toLowerCase().includes(q));
  }, [departments, deptSearch]);

  const fetchAccounts = async () => {
    setLoading(true);
    try {
      const res = await api.list({ page, limit, search: debouncedSearch });
      setAccounts(res.data || []);
      setSource(res.source);
      setTotal(res.pagination?.total || 0);
      setTotalPages(res.pagination?.totalPages || 1);
    } catch (e) {
      showAlert('error', 'Failed to load', e.message);
    } finally {
      setLoading(false);
    }
  };

  const showAlert = (type, title, message) =>
    setAlertModal({ open: true, type, title, message });

  //  Form
  const openCreate = () => {
    setForm(emptyForm); setFile(null); setPreview(null); setErrors({});
    setDeptOpen(false); setDeptSearch('');
    setFormModal({ open: true, editId: null });
  };

  const openEdit = async (acc) => {
    try {
      const d = await api.getOne(acc.id);
      setForm({
        username: d.username || '',
        password: '',
        email: d.email || '',
        fullname: d.fullname || '',
        date_of_birth: d.date_of_birth ? String(d.date_of_birth).slice(0, 10) : '',
        address: d.address || '',
        phone_number: d.phone_number || '',
        role: d.role || 'staff',
        department: d.department || '',
        department_id: d.department_id ? String(d.department_id) : '',
        position: d.position || '',
        is_active: !!d.is_active,
      });
      setPreview(d.profile_image ? `${IMG_BASE}${d.profile_image}` : null);
      setFile(null); setErrors({});
      setDeptOpen(false); setDeptSearch('');
      setFormModal({ open: true, editId: acc.id });
    } catch (e) { showAlert('error', 'Failed', e.message); }
  };

  const validate = () => {
    const errs = {};
    if (!form.username.trim()) errs.username = 'Required';
    if (!formModal.editId && !form.password.trim()) errs.password = 'Required';
    if (!form.email.trim()) errs.email = 'Required';
    else if (!/^\S+@\S+\.\S+$/.test(form.email)) errs.email = 'Invalid email';
    if (!form.fullname.trim()) errs.fullname = 'Required';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (k === 'department') return;
        if (v !== null && v !== undefined) fd.append(k, v);
      });
      if (file) fd.append('profile_image', file);

      if (formModal.editId) {
        const r = await api.update(formModal.editId, fd);
        setFormModal({ open: false, editId: null });
        if (r.qr_regenerated && r.qr_code) {
          setQrModal({ open: true, img: r.qr_code, name: form.username });
        } else {
          showAlert('success', 'Updated', 'Account updated successfully.');
        }
      } else {
        const created = await api.create(fd);
        setFormModal({ open: false, editId: null });
        if (created.qr_code) setQrModal({ open: true, img: created.qr_code, name: form.username });
        else showAlert('success', 'Created', 'Account created successfully.');
      }
      fetchAccounts();
    } catch (err) {
      showAlert('error', 'Failed', err.message);
    } finally { setSubmitting(false); }
  };

  const regenerateQr = async () => {
    if (!formModal.editId) return;
    setQrRefreshing(true);
    try {
      const r = await api.regenerateQr(formModal.editId);
      setQrModal({ open: true, img: r.qr_code, name: form.username });
      showAlert('success', 'QR Regenerated', 'A new QR code was generated for this account.');
      fetchAccounts();
    } catch (e) {
      showAlert('error', 'Failed', e.message);
    } finally {
      setQrRefreshing(false);
    }
  };

  //  Delete / Toggle / QR / Details
  const askDelete = (acc) => setConfirmModal({ open: true, id: acc.id, name: acc.username, loading: false });

  const doDelete = async () => {
    setConfirmModal(c => ({ ...c, loading: true }));
    try {
      await api.remove(confirmModal.id);
      const deletedName = confirmModal.name;
      setConfirmModal({ open: false, id: null, name: '', loading: false });
      showAlert('success', 'Deleted', `Account "${deletedName}" deleted.`);
      if (accounts.length === 1 && page > 1) setPage(p => p - 1);
      else fetchAccounts();
    } catch (e) {
      setConfirmModal(c => ({ ...c, loading: false }));
      showAlert('error', 'Failed', e.message);
    }
  };

  const handleToggle = async (id) => {
    try { await api.toggle(id); fetchAccounts(); }
    catch (e) { showAlert('error', 'Failed', e.message); }
  };

  const showQr = async (acc) => {
    try {
      const r = await api.getQr(acc.id);
      setQrModal({ open: true, img: r.qr_code, name: r.username });
    } catch (e) { showAlert('error', 'Failed', e.message); }
  };

  const showDetails = async (acc) => {
    try {
      const d = await api.getOne(acc.id);
      setDetailModal({ open: true, data: d });
    } catch (e) { showAlert('error', 'Failed', e.message); }
  };

  //  Helpers
  const roleBadge = (role) => ({
    admin: 'bg-blue-100 text-blue-700 border-blue-200',
    manager: 'bg-amber-100 text-amber-700 border-amber-200',
    staff: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  }[role] || 'bg-gray-100 text-gray-700');

  const roleGlow = (role) => ({
    admin: 'from-blue-500 to-indigo-600',
    manager: 'from-amber-500 to-orange-600',
    staff: 'from-emerald-500 to-teal-600',
  }[role] || 'from-gray-400 to-gray-500');

  const initials = (name) => (name || '?').trim().charAt(0).toUpperCase();

  const fmtDate = (v) => {
    if (!v) return '—';
    const d = new Date(v);
    return isNaN(d) ? String(v) : d.toLocaleDateString();
  };

  const pageNumbers = useMemo(() => {
    const arr = [], max = 5;
    let start = Math.max(1, page - Math.floor(max / 2));
    let end = Math.min(totalPages, start + max - 1);
    start = Math.max(1, end - max + 1);
    for (let i = start; i <= end; i++) arr.push(i);
    return arr;
  }, [page, totalPages]);

  return (
    <div className="min-h-screen rounded-xl p-4 md:p-8 text-[var(--text-color)] bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)] ">
      <div className="max-w-7xl mx-auto">

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <span className="p-3 rounded-xl bg-[var(--background-color)] text-[var(--text-color)] flex items-center justify-center shadow-lg">
              <i className="fa-solid fa-user-shield"></i>
            </span>
            <p className="text-sm text-[var(--text-color)] bg-[var(--background-color)] p-2 rounded-lg">{total} total</p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative">
              <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2"></i>
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search accounts..."
                className="pl-10 pr-4 py-2.5 rounded-xl border border-[var(--background-color)] bg-[var(--background-color)]
                           focus:outline-none focus:ring-2 focus:ring-[var(--background-color)] w-full sm:w-64 transition"
              />
            </div>
            <button
              onClick={openCreate}
              className="px-4 py-2.5 bg-[var(--background-color)] rounded-xl font-medium cursor-pointer
                         flex items-center justify-center gap-2 shadow-lg
                         hover:scale-105 active:scale-95 transition-transform"
            >
              <i className="fa-solid fa-plus"></i> New Account
            </button>
          </div>
        </div>

        {/* Card grid */}
        {loading ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="bg-[var(--background-color)] rounded-2xl p-5 shadow-sm animate-pulse">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-14 h-14 rounded-full bg-[var(--second-background-color)]" />
                  <div className="flex-1">
                    <div className="h-4 bg-[var(--second-background-color)] rounded w-3/4 mb-2" />
                    <div className="h-3 bg-[var(--second-background-color)] rounded w-1/2" />
                  </div>
                </div>
                <div className="h-3 bg-[var(--second-background-color)] rounded w-full mb-2" />
                <div className="h-3 bg-[var(--second-background-color)] rounded w-2/3 mb-4" />
                <div className="flex gap-2">
                  <div className="h-8 bg-[var(--second-background-color)] rounded flex-1" />
                  <div className="h-8 bg-[var(--second-background-color)] rounded w-8" />
                  <div className="h-8 bg-[var(--second-background-color)] rounded w-8" />
                </div>
              </div>
            ))}
          </div>
        ) : accounts.length === 0 ? (
          <div className="bg-[var(--background-color)] rounded-2xl p-16 text-center text-[var(--text-color)] shadow-sm">
            <i className="fa-solid fa-inbox text-5xl mb-4 block opacity-50"></i>
            <p className="font-medium text-lg">No accounts found</p>
            <p className="text-sm mt-1">Try adjusting your search or create a new account</p>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
            {accounts.map((a, idx) => (
              <div
                key={a.id}
                className="group relative bg-[var(--background-color)] rounded-2xl shadow-sm hover:shadow-xl
                           transition-all duration-300 hover:-translate-y-1 overflow-hidden"
                style={{ animation: `fadeInCard 400ms ease-out ${idx * 40}ms both` }}
              >
                <div className="p-5">
                  <div className="flex items-start gap-3 mb-4">
                    {a.profile_image ? (
                      <img
                        src={`${IMG_BASE}${a.profile_image}`}
                        alt={a.username}
                        className="w-14 h-14 rounded-full object-cover border-2 border-white shadow-md shrink-0"
                      />
                    ) : (
                      <div className={`w-14 h-14 rounded-full bg-[var(--second-background-color)]
                                       flex items-center justify-center text-xl font-bold shadow-md shrink-0`}>
                        {initials(a.fullname)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="font-bold  truncate">{a.fullname}</h3>
                      <p className="text-xs  truncate">@{a.username}</p>
                      <span className={`inline-block mt-1 text-[10px]  px-2 py-0.5 rounded-full border capitalize ${roleBadge(a.role)}`}>
                        {a.role}
                      </span>
                    </div>
                    <button
                      onClick={() => handleToggle(a.id)}
                      title={a.is_active ? 'Deactivate' : 'Activate'}
                      className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${a.is_active ? 'bg-[var(--second-background-color)]' : 'bg-gray-300'
                        }`}
                    >
                      <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow
                                        transition-transform duration-300 ${a.is_active ? 'translate-x-4' : ''
                        }`} />
                    </button>
                  </div>

                  <div className="space-y-1.5 text-sm mb-4">
                    <div className="flex items-center gap-2  truncate">
                      <i className="fa-solid fa-envelope w-4  shrink-0"></i>
                      <span className="truncate">{a.email}</span>
                    </div>
                    <div className="flex items-center gap-2  truncate">
                      <i className="fa-solid fa-phone w-4  shrink-0"></i>
                      <span className="truncate">{a.phone_number || '—'}</span>
                    </div>
                    <div className="flex items-center gap-2  truncate">
                      <i className="fa-solid fa-briefcase w-4  shrink-0"></i>
                      <span className="truncate">
                        {a.department || '—'}
                        {a.position && <span> · {a.position}</span>}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 pt-3 border-t border-[var(--text-color)]">
                    <button
                      onClick={() => showDetails(a)}
                      className="flex-1 h-9 rounded-lg bg-[var(--second-background-color)] 
                                 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:scale-105 cursor-pointer
                                 transition active:scale-95"
                    >
                      <i className="fa-solid fa-eye"></i> Details
                    </button>
                    <button
                      onClick={() => showQr(a)}
                      className="w-9 h-9 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-600
                                 inline-flex items-center justify-center transition cursor-pointer
                                 hover:scale-110 active:scale-95"
                      title="QR Code"
                    >
                      <i className="fa-solid fa-qrcode text-sm"></i>
                    </button>
                    <button
                      onClick={() => openEdit(a)}
                      className="w-9 h-9 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-600
                                 inline-flex items-center justify-center transition cursor-pointer
                                 hover:scale-110 active:scale-95"
                      title="Edit"
                    >
                      <i className="fa-solid fa-pen text-sm"></i>
                    </button>
                    <button
                      onClick={() => askDelete(a)}
                      className="w-9 h-9 rounded-lg bg-red-50 hover:bg-red-100 text-red-600
                                 inline-flex items-center justify-center transition cursor-pointer
                                 hover:scale-110 active:scale-95"
                      title="Delete"
                    >
                      <i className="fa-solid fa-trash text-sm"></i>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {!loading && accounts.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-6 px-2 bg-[var(--background-color)] py-3 rounded-xl shadow-sm">
            <div className="text-xs">
              Showing{' '}
              <span>
                {total === 0 ? 0 : (page - 1) * limit + 1}
              </span>{' '}
              –{' '}
              <span>
                {Math.min(page * limit, total)}
              </span>{' '}
              of <span>{total}</span>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={limit}
                onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }}
                className="text-xs px-2 py-1.5 rounded-lg bg-[var(--second-background-color)] text-[var(--text-color)] cursor-pointer
                           focus:outline-none focus:ring-2 focus:ring-[var(--second-background-color)] transition"
              >
                {[6, 9, 12, 24].map(n => <option key={n} value={n}>{n} / page</option>)}
              </select>

              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="w-8 h-8 rounded-lg border border-gray-200 bg-[var(--background-color)] text-[var(--text-color)]
                           hover:bg-[var(--second-background-color)] disabled:opacity-40 disabled:cursor-not-allowed
                           flex items-center justify-center transition"
              >
                <i className="fa-solid fa-chevron-left text-xs"></i>
              </button>

              {pageNumbers.map(n => (
                <button
                  key={n}
                  onClick={() => setPage(n)}
                  className={`w-8 h-8 rounded-lg text-xs  transition ${n === page
                    ? 'bg-[var(--second-background-color)] shadow-lg'
                    : 'border border-gray-200 bg-[var(--background-color)] text-[var(--text-color)] hover:bg-[var(--second-background-color)]'
                    }`}
                >
                  {n}
                </button>
              ))}

              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="w-8 h-8 rounded-lg border border-gray-200 bg-[var(--background-color)] text-[var(--text-color)]
                           hover:bg-[var(--second-background-color)] disabled:opacity-40 disabled:cursor-not-allowed
                           flex items-center justify-center transition"
              >
                <i className="fa-solid fa-chevron-right text-xs"></i>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ============ FORM MODAL ============ */}
      <ModalShell
        open={formModal.open}
        onClose={() => !submitting && setFormModal({ open: false, editId: null })}
        size="xl"
        fitScreen
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-3 shrink-0 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)] ">
          <h2 className="text-base sm:text-lg font-bold  flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[var(--background-color)] flex items-center justify-center">
              <i className={`fa-solid ${formModal.editId ? 'fa-user-pen' : 'fa-user-plus'}`}></i>
            </span>
            {formModal.editId ? 'Edit Account' : 'Create Account'}
          </h2>
          <button
            onClick={() => !submitting && setFormModal({ open: false, editId: null })}
            className="w-8 h-8 rounded-lg  hover: hover:bg-[var(--background-color)]
                       flex items-center justify-center transition"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 bg-[var(--background-color)] text-[var(--text-color)] rounded-b-2xl">
          <div className="overflow-y-auto px-5 sm:px-6 py-4 flex-1">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* avatar */}
              <div className="md:col-span-2 flex items-center gap-4">
                <div className="relative">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[var(--second-background-color)]
                                  flex items-center justify-center overflow-hidden">
                    {preview ? (
                      <img src={preview} alt="preview" className="w-full h-full object-cover" />
                    ) : (
                      <i className="fa-solid fa-user text-xl sm:text-2xl "></i>
                    )}
                  </div>
                  {preview && (
                    <button
                      type="button"
                      onClick={() => { setFile(null); setPreview(null); }}
                      className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-red-500 text-white
                                 text-xs flex items-center justify-center shadow hover:bg-red-600"
                      title="Remove"
                    >
                      <i className="fa-solid fa-xmark"></i>
                    </button>
                  )}
                </div>
                <label className="cursor-pointer px-4 py-2 bg-[var(--second-background-color)] rounded-lg
                                  text-sm font-medium transition
                                  hover:scale-105 active:scale-95">
                  <i className="fa-solid fa-upload mr-2"></i>Upload Image
                  <input
                    type="file" accept="image/*" className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) { setFile(f); setPreview(URL.createObjectURL(f)); }
                    }}
                  />
                </label>
              </div>

              {/* QR regenerate panel (edit mode only) */}
              {formModal.editId && (
                <div className="md:col-span-2 flex items-center justify-between gap-3
                                bg-[var(--background-color)] rounded-lg px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <i className="fa-solid fa-qrcode text-lg"></i>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Login QR Code</p>
                      <p className="text-xs truncate">
                        Regenerate a new QR — the old one stops working immediately.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={regenerateQr}
                    disabled={qrRefreshing}
                    className="px-3 py-2 text-xs  rounded-lg
                               hover:bg-[var(--second-background-color)] disabled:opacity-60 transition cursor-pointer
                               hover:scale-105 active:scale-95 flex items-center gap-2 shrink-0"
                  >
                    <i className={`fa-solid fa-rotate ${qrRefreshing ? 'fa-spin' : ''}`}></i>
                    {qrRefreshing ? 'Regenerating…' : 'Regenerate'}
                  </button>
                </div>
              )}

              <Field error={errors.username}>
                <label>Username</label>
                <input value={form.username}
                  onChange={e => setForm({ ...form, username: e.target.value })}
                  className={input(errors.username)} placeholder="bunrith" />
              </Field>

              <Field error={errors.password}>
                <label>{formModal.editId ? 'Password (leave blank to keep)' : 'Password'}</label>
                <input type="password" value={form.password}
                  onChange={e => setForm({ ...form, password: e.target.value })}
                  className={input(errors.password)} placeholder="••••••••" />
              </Field>

              <Field error={errors.email}>
                <label>Email</label>
                <input type="email" value={form.email}
                  onChange={e => setForm({ ...form, email: e.target.value })}
                  className={input(errors.email)} placeholder="bunrith@example.com" />
              </Field>

              <Field error={errors.fullname}>
                <label>Full Name</label>
                <input value={form.fullname}
                  onChange={e => setForm({ ...form, fullname: e.target.value })}
                  className={input(errors.fullname)} placeholder="Pich Bunrith" />
              </Field>

              <Field>
                <label>Date of Birth</label>
                <input type="date" value={form.date_of_birth}
                  onChange={e => setForm({ ...form, date_of_birth: e.target.value })}
                  className={input()} />
              </Field>

              <Field>
                <label>Phone Number</label>
                <input value={form.phone_number}
                  onChange={e => setForm({ ...form, phone_number: e.target.value })}
                  className={input()} placeholder="+855 12 345 678" />
              </Field>

              <Field>
                <label>Role</label>
                <select value={form.role}
                  onChange={e => setForm({ ...form, role: e.target.value })}
                  className={input()}>
                  {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </Field>

              {/* ====== Searchable Department Select ====== */}
              <Field>
                <label>Department</label>
                <div className="relative" ref={deptBoxRef}>
                  {/* Trigger / search input */}
                  <div
                    className={`${input()} flex items-center gap-2 cursor-text`}
                    onClick={() => setDeptOpen(true)}
                  >
                    <i className="fa-solid fa-building text-xs opacity-60"></i>
                    <input
                      value={deptOpen ? deptSearch : (form.department || '')}
                      onChange={(e) => {
                        setDeptSearch(e.target.value);
                        if (!deptOpen) setDeptOpen(true);
                      }}
                      onFocus={() => setDeptOpen(true)}
                      placeholder={form.department || 'Search department...'}
                      className="flex-1 bg-transparent outline-none text-sm min-w-0"
                    />
                    {form.department && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setForm({ ...form, department: '', department_id: '' });
                          setDeptSearch('');
                        }}
                        className="w-5 h-5 rounded-full hover:bg-black/10 flex items-center justify-center shrink-0"
                        title="Clear"
                      >
                        <i className="fa-solid fa-xmark text-[10px]"></i>
                      </button>
                    )}
                    <i className={`fa-solid fa-chevron-down text-[10px] opacity-60 transition-transform ${deptOpen ? 'rotate-180' : ''}`}></i>
                  </div>

                  {/* Dropdown */}
                  {deptOpen && (
                    <div className="absolute z-30 left-0 right-0 mt-1 bg-[var(--second-background-color)] rounded-lg shadow-2xl
                                    max-h-56 overflow-y-auto hide-scrollbar animate-[popIn_150ms_ease-out]">
                      {deptLoading ? (
                        <div className="px-3 py-3 text-xs text-gray-500 flex items-center gap-2">
                          <i className="fa-solid fa-spinner fa-spin"></i> Loading departments…
                        </div>
                      ) : filteredDepartments.length === 0 ? (
                        <div className="px-3 py-3 text-xs text-gray-500">
                          {departments.length === 0
                            ? 'No departments yet. Create one first.'
                            : 'No matches.'}
                        </div>
                      ) : (
                        filteredDepartments.map(d => {
                          const selected = String(form.department_id) === String(d.id);
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => {
                                setForm({ ...form, department: d.name, department_id: String(d.id) });
                                setDeptSearch('');
                                setDeptOpen(false);
                              }}
                              className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2
                                          transition hover:scale-105 hide-scrollbar
                                          ${selected ? 'bg-[var(--second-background-color)] font-medium' : ''}`}
                            >
                              <span className="truncate flex items-center gap-2">
                                <i className="fa-solid fa-building text-xs"></i>
                                {d.name}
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

              <Field>
                <label>Position</label>
                <input value={form.position}
                  onChange={e => setForm({ ...form, position: e.target.value })}
                  className={input()} placeholder="e.g. Manager, Developer" />
              </Field>

              <Field>
                <label>Address</label>
                <textarea rows="2" value={form.address}
                  onChange={e => setForm({ ...form, address: e.target.value })}
                  className={input()} placeholder="Street, City, Country" />
              </Field>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3
                          bg-[var(--background-color)] shrink-0">
            <label className="flex items-center gap-3 text-sm cursor-pointer select-none group">
              <div className="relative">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={e => setForm({ ...form, is_active: e.target.checked })}
                  className="sr-only peer"
                />
                {/* Checkbox box */}
                <div className="
      w-5 h-5 rounded-md border-2 border-gray-300 
      transition-all duration-300 ease-out
      peer-checked:bg-[var(--second-background-color)] peer-checked:border-[var(--second-background-color)]
      peer-checked:scale-110
      group-hover:border-[var(--second-background-color)]
      group-active:scale-90
      flex items-center justify-center
      shadow-sm peer-checked:shadow-[var(--second-background-color)] peer-checked:shadow-md
    ">
                  {/* Checkmark */}
                  <svg
                    className="
          w-3 h-3 text-white
          transition-all duration-300 ease-out
          scale-0 opacity-0
          peer-checked:scale-100 peer-checked:opacity-100
        "
                    viewBox="0 0 12 10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="1.5,5 4.5,8 10.5,1.5" />
                  </svg>
                </div>
                {/* Ripple effect */}
                <span className="
      absolute inset-0 rounded-md
      peer-checked:animate-ping
      bg-[var(--second-background-color)] opacity-0 peer-checked:opacity-30
      pointer-events-none
      [animation-duration:600ms]
    " />
              </div>
              <span className="transition-colors duration-200 group-hover:text-[var(--second-background-color)]">
                Account Active
              </span>
            </label>
            <div className="flex gap-2">
              <button type="button"
                onClick={() => !submitting && setFormModal({ open: false, editId: null })}
                className="px-4 py-2 rounded-lg hover:bg-[var(--second-background-color)] cursor-pointer
                           font-medium transition hover:scale-105 active:scale-95">
                Cancel
              </button>
              <button type="submit" disabled={submitting}
                className="px-4 py-2 rounded-lg bg-[var(--second-background-color)]
                           font-medium disabled:opacity-50 flex items-center gap-2 cursor-pointer
                           shadow-lg transition hover:scale-105 active:scale-95">
                {submitting && <i className="fa-solid fa-spinner fa-spin"></i>}
                {formModal.editId ? 'Update' : 'Create'}
              </button>
            </div>
          </div>
        </form>
      </ModalShell>

      {/* ============ DETAIL MODAL ============ */}
      <ModalShell
        open={detailModal.open}
        onClose={() => setDetailModal({ open: false, data: null })}
        size="md"
      >
        {detailModal.data && (
          <>
            <div className="relative px-6 pt-6 pb-4 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)] rounded-t-2xl">
              <button
                onClick={() => setDetailModal({ open: false, data: null })}
                className="absolute top-4 right-4 w-8 h-8 rounded-lg text-white/80
                           hover:text-white hover:bg-white/20 transition flex items-center justify-center"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
              <div className="flex items-center gap-4">
                {detailModal.data.profile_image ? (
                  <img
                    src={`${IMG_BASE}${detailModal.data.profile_image}`}
                    alt={detailModal.data.username}
                    className="w-16 h-16 rounded-full object-cover shadow-lg"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-white/20 border-2 border-white/60
                                  flex items-center justify-center text-2xl font-bold">
                    {initials(detailModal.data.fullname)}
                  </div>
                )}
                <div>
                  <h3 className="text-lg font-bold">{detailModal.data.fullname}</h3>
                  <p className="text-sm">@{detailModal.data.username}</p>
                  <span className="inline-block mt-1 text-xs  px-2 py-0.5 rounded-full
                                   bg-white/20 border border-white/40 capitalize">
                    {detailModal.data.role}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm bg-[var(--background-color)]">
              <div>Email: {detailModal.data.email}</div>
              <div>Phone: {detailModal.data.phone_number || '—'}</div>
              <div>Date of Birth: {detailModal.data.date_of_birth ? String(detailModal.data.date_of_birth).slice(0, 10).split('-').reverse().join('/') : '—'}</div>
              <div>Department: {detailModal.data.department || '—'}</div>
              <div>Position: {detailModal.data.position || '—'}</div>
              <div>Status: <span className={detailModal.data.is_active ? 'text-emerald-600 bg-emerald-100 p-2 rounded-lg' : 'text-red-500 bg-red-100 p-2 rounded-lg'}>
                {detailModal.data.is_active ? 'Active' : 'Inactive'}
              </span></div>
              <div className="sm:col-span-2">Address: {detailModal.data.address || '—'}</div>
              <div>Created: {fmtDate(detailModal.data.created_at)}</div>
            </div>
          </>
        )}
      </ModalShell>

      {/* ============ QR MODAL ============ */}
      <ModalShell
        open={qrModal.open}
        onClose={() => setQrModal({ open: false, img: null, name: '' })}
        size="sm"
      >
        <div className="p-6 text-center bg-[var(--background-color)] rounded-2xl">
          <h3 className="text-lg font-bold mb-1">
            <i className="fa-solid fa-qrcode mr-2"></i>QR Code
          </h3>
          <p className="text-sm  mb-4">@{qrModal.name}</p>
          {qrModal.img ? (
            <img src={qrModal.img} alt="QR" className="mx-auto w-64 h-64 border rounded-xl" />
          ) : (
            <div className="mx-auto w-64 h-64 border rounded-xl flex items-center justify-center ">
              No QR available
            </div>
          )}
          <div className="flex gap-2 mt-4">
            <a
              href={qrModal.img || '#'}
              download={`qr_${qrModal.name}.png`}
              className={`flex-1 py-2 bg-[var(--second-background-color)] rounded-lg
                          font-medium text-sm transition hover:scale-105 active:scale-95
                          ${!qrModal.img ? 'pointer-events-none opacity-50' : ''}`}
            >
              <i className="fa-solid fa-download mr-2"></i>Download
            </a>
            <button
              onClick={() => setQrModal({ open: false, img: null, name: '' })}
              className="flex-1 py-2 hover:bg-[var(--second-background-color)] rounded-lg cursor-pointer
                         font-medium text-sm transition hover:scale-105 active:scale-95"
            >
              Close
            </button>
          </div>
        </div>
      </ModalShell>

      {/* ============ CONFIRM DELETE ============ */}
      <ModalShell
        open={confirmModal.open}
        onClose={() => !confirmModal.loading && setConfirmModal({ open: false, id: null, name: '', loading: false })}
        size="sm"
        hideClose
      >
        <div className="p-6 text-center bg-[var(--background-color)] rounded-2xl">
          <div className="mx-auto w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mb-4
                          animate-[popIn_300ms_ease-out]">
            <i className="fa-solid fa-triangle-exclamation text-red-500 text-2xl"></i>
          </div>
          <h3 className="text-lg font-bold">Delete Account?</h3>
          <p className="text-sm mt-2">
            Are you sure you want to delete <span className="font-bold">@{confirmModal.name}</span>?
            This action cannot be undone.
          </p>
          <div className="flex gap-2 mt-6">
            <button
              onClick={() => setConfirmModal({ open: false, id: null, name: '', loading: false })}
              disabled={confirmModal.loading}
              className="flex-1 py-2.5 hover:bg-[var(--second-background-color)] hover:scale-105 active:scale-95 rounded-lg cursor-pointer
                         text-sm transition"
            >
              Cancel
            </button>
            <button
              onClick={doDelete}
              disabled={confirmModal.loading}
              className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg hover:scale-105 active:scale-95 cursor-pointer
                         font-medium text-sm disabled:opacity-50 flex items-center justify-center gap-2 transition"
            >
              {confirmModal.loading && <i className="fa-solid fa-spinner fa-spin"></i>}
              Delete
            </button>
          </div>
        </div>
      </ModalShell>

      {/* ============ ALERT ============ */}
      <ModalShell
        open={alertModal.open}
        onClose={() => setAlertModal({ ...alertModal, open: false })}
        size="sm"
        hideClose
      >
        <div className="p-6 text-center bg-[var(--background-color)] rounded-2xl">
          <div className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-4
                           animate-[popIn_300ms_ease-out] ${alertModal.type === 'success' ? 'bg-emerald-100' :
              alertModal.type === 'error' ? 'bg-red-100' : 'bg-blue-100'
            }`}>
            <i className={`fa-solid text-2xl ${alertModal.type === 'success' ? 'fa-circle-check text-emerald-500' :
              alertModal.type === 'error' ? 'fa-circle-xmark text-red-500' :
                'fa-circle-info text-blue-500'
              }`}></i>
          </div>
          <h3 className="text-lg font-bold">{alertModal.title}</h3>
          <p className="text-sm mt-2 break-words">{alertModal.message}</p>
          <button
            onClick={() => setAlertModal({ ...alertModal, open: false })}
            className="mt-6 w-full py-2.5 bg-[var(--second-background-color)] rounded-lg
                       font-medium text-sm transition hover:scale-[1.02] active:scale-95"
          >
            OK
          </button>
        </div>
      </ModalShell>

      <style>{`
        @keyframes fadeInCard {
          from { opacity: 0; transform: translateY(10px) scale(0.98); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes popIn {
          0%   { transform: scale(0.6); opacity: 0; }
          60%  { transform: scale(1.1); opacity: 1; }
          100% { transform: scale(1); }
        }
        @keyframes modalEnter {
          from { opacity: 0; transform: scale(0.95) translateY(10px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes overlayFade {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
      `}</style>
    </div>
  );
}

// ================= Reusable =================
function Field({ label, children, error, className = '' }) {
  return (
    <div className={className}>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      {children}
      {error && <p className="text-xs text-red-500 mt-1 animate-[popIn_200ms_ease-out]">{error}</p>}
    </div>
  );
}

function DetailItem({ icon, label, value, valueClass = '', className = '' }) {
  return (
    <div className={className}>
      <div className="text-xs uppercase tracking-wide  mb-1">
        <i className={`fa-solid ${icon} mr-1`}></i>{label}
      </div>
      <div className={`font-medium text-gray-800 break-words ${valueClass}`}>
        {value || '—'}
      </div>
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

  const sizeClass = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-3xl',
    xl: 'max-w-4xl',
  }[size] || 'max-w-lg';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
      style={{ animation: 'overlayFade 200ms ease-out' }}
    >
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={() => !hideClose && onClose?.()}
      />
      <div
        className={`relative bg-white rounded-2xl shadow-2xl w-full ${sizeClass}
                    flex flex-col overflow-hidden
                    ${fitScreen
            ? 'max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)]'
            : 'max-h-[90vh]'}`}
        style={{ animation: 'modalEnter 300ms cubic-bezier(0.34, 1.56, 0.64, 1)' }}
      >
        {children}
      </div>
    </div>
  );
}

const input = (err) =>
  `w-full px-3 py-2.5 rounded-lg border ${err ? 'border-red-400 ring-2 ring-red-100' : 'border-none'
  } bg-[var(--second-background-color)] focus:outline-none focus:ring-2 focus:ring-[var(--second-background-color)] focus:border-transparent
   text-sm transition`;