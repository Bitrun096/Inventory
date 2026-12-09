import React, { useEffect, useMemo, useState } from 'react';
import History_add_category from './History_add_category';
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

const categoryApi = {
    list: (params = {}) => {
        const q = new URLSearchParams(
            Object.fromEntries(
                Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
            )
        ).toString();
        return request(`/api/categories${q ? `?${q}` : ''}`);
    },
    getOne: (id) => request(`/api/categories/${id}`),
    getHistory: (id) => request(`/api/categories/${id}/history`),
    create: (data) =>
        request('/api/categories', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) =>
        request(`/api/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id) =>
        request(`/api/categories/${id}`, { method: 'DELETE' }),
};

const IMG_BASE = API_BASE_URL;

export function buildImageUrl(path) {
    if (!path) return null;
    const p = String(path).replace(/\\/g, '/');
    const normalized = p.startsWith('/') ? p : `/${p}`;
    return `${IMG_BASE}${normalized}`;
}

// ================= Component =================
const emptyForm = { name: '', description: '' };

export default function Add_category() {
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(9);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(1);

    const [formModal, setFormModal] = useState({ open: false, editId: null });
    const [form, setForm] = useState(emptyForm);
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);

    const [detailModal, setDetailModal] = useState({ open: false, data: null });
    const [historyModal, setHistoryModal] = useState({ open: false, id: null, name: '' });
    const [confirmModal, setConfirmModal] = useState({ open: false, id: null, name: '', loading: false });
    const [alertModal, setAlertModal] = useState({ open: false, type: 'success', title: '', message: '' });

    useEffect(() => { fetchCategories(); /* eslint-disable-next-line */ }, [page, limit, debouncedSearch]);

    useEffect(() => {
        const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 350);
        return () => clearTimeout(t);
    }, [search]);

    const showAlert = (type, title, message) =>
        setAlertModal({ open: true, type, title, message });

    const fetchCategories = async () => {
        setLoading(true);
        try {
            const res = await categoryApi.list({ page, limit, search: debouncedSearch });
            setCategories(res.data || []);
            setTotal(res.pagination?.total || 0);
            setTotalPages(res.pagination?.totalPages || 1);
        } catch (e) {
            showAlert('error', 'Failed to load', e.message);
        } finally {
            setLoading(false);
        }
    };

    // ---- Form ----
    const openCreate = () => {
        setForm(emptyForm); setErrors({});
        setFormModal({ open: true, editId: null });
    };

    const openEdit = (cat) => {
        setForm({
            name: cat.name || '',
            description: cat.description || '',
        });
        setErrors({});
        setFormModal({ open: true, editId: cat.id });
    };

    const validate = () => {
        const errs = {};
        if (!form.name.trim()) errs.name = 'Required';
        else if (form.name.length > 100) errs.name = 'Max 100 characters';
        setErrors(errs);
        return Object.keys(errs).length === 0;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!validate()) return;
        setSubmitting(true);
        try {
            const payload = {
                name: form.name.trim(),
                description: form.description.trim() || null,
            };
            if (formModal.editId) {
                await categoryApi.update(formModal.editId, payload);
                setFormModal({ open: false, editId: null });
                showAlert('success', 'Updated', 'Category updated successfully.');
            } else {
                await categoryApi.create(payload);
                setFormModal({ open: false, editId: null });
                showAlert('success', 'Created', 'Category created successfully.');
            }
            fetchCategories();
        } catch (err) {
            showAlert('error', 'Failed', err.message);
        } finally {
            setSubmitting(false);
        }
    };

    // ---- Delete / Details / History ----
    const askDelete = (cat) =>
        setConfirmModal({ open: true, id: cat.id, name: cat.name, loading: false });

    const doDelete = async () => {
        setConfirmModal(c => ({ ...c, loading: true }));
        try {
            await categoryApi.remove(confirmModal.id);
            const nm = confirmModal.name;
            setConfirmModal({ open: false, id: null, name: '', loading: false });
            showAlert('success', 'Deleted', `Category "${nm}" deleted.`);
            if (categories.length === 1 && page > 1) setPage(p => p - 1);
            else fetchCategories();
        } catch (e) {
            setConfirmModal(c => ({ ...c, loading: false }));
            showAlert('error', 'Failed', e.message);
        }
    };

    const showDetails = async (cat) => {
        try {
            const d = await categoryApi.getOne(cat.id);
            setDetailModal({ open: true, data: d.data || d });
        } catch (e) { showAlert('error', 'Failed', e.message); }
    };

    const showHistory = (cat) =>
        setHistoryModal({ open: true, id: cat.id, name: cat.name });

    // ---- Helpers ----
    const initials = (name) => (name || '?').trim().charAt(0).toUpperCase();
    const fmtDate = (v) => {
        if (!v) return '—';
        const d = new Date(v);
        return isNaN(d) ? String(v) : d.toLocaleString();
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
        <div className="min-h-screen rounded-xl p-4 md:p-8 text-[var(--text-color)] bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)]">
            <div className="max-w-7xl mx-auto">

                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
                    <div className="flex items-center gap-3">
                        <span className="p-3 rounded-xl bg-[var(--background-color)] text-[var(--text-color)] flex items-center justify-center shadow-lg">
                            <i className="fa-solid fa-tags"></i>
                        </span>
                        <div>
                            <p className="text-sm text-[var(--text-color)] bg-[var(--background-color)] p-2 rounded-lg inline-block mt-1">
                                {total} total
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="relative">
                            <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2"></i>
                            <input
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder="Search categories..."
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
                            <i className="fa-solid fa-plus"></i> New Category
                        </button>
                    </div>
                </div>

                {/* Card grid */}
                {loading ? (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
                        {Array.from({ length: 6 }).map((_, i) => (
                            <div key={i} className="bg-[var(--background-color)] rounded-2xl p-5 shadow-sm animate-pulse">
                                <div className="flex items-center gap-3 mb-4">
                                    <div className="w-12 h-12 rounded-xl bg-[var(--second-background-color)]" />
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
                ) : categories.length === 0 ? (
                    <div className="bg-[var(--background-color)] rounded-2xl p-16 text-center text-[var(--text-color)] shadow-sm">
                        <i className="fa-solid fa-inbox text-5xl mb-4 block opacity-50"></i>
                        <p className="font-medium text-lg">No categories found</p>
                        <p className="text-sm mt-1">Try adjusting your search or create a new category</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
                        {categories.map((cat, idx) => (
                            <div
                                key={cat.id}
                                className="group relative bg-[var(--background-color)] rounded-2xl shadow-sm hover:shadow-xl
                           transition-all duration-300 hover:-translate-y-1 overflow-hidden"
                                style={{ animation: `fadeInCard 400ms ease-out ${idx * 40}ms both` }}
                            >
                                <div className="p-5">
                                    <div className="flex items-start gap-3 mb-4">
                                        <div className="min-w-0 flex-1">
                                            <h3 className="font-bold truncate">{cat.name}</h3>
                                            <p className="text-[11px] mt-1 truncate">
                                                <i className="fa-regular fa-clock mr-1"></i>
                                                {fmtDate(cat.created_at)}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="space-y-1.5 text-sm mb-4 min-h-[60px]">
                                        <div className="flex items-start gap-2">
                                            <i className="fa-solid fa-align-left w-4 mt-1 shrink-0"></i>
                                            <span className="line-clamp-2">
                                                {cat.description || <span>No description</span>}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 pt-3 border-t border-[var(--text-color)]/10">
                                        <button
                                            onClick={() => showDetails(cat)}
                                            className="flex-1 h-9 rounded-lg bg-[var(--second-background-color)]
                                 text-xs font-medium inline-flex items-center justify-center gap-1.5
                                 hover:scale-105 cursor-pointer transition active:scale-95"
                                        >
                                            <i className="fa-solid fa-eye"></i> Details
                                        </button>
                                        <button
                                            onClick={() => showHistory(cat)}
                                            className="w-9 h-9 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-600
                                 inline-flex items-center justify-center transition cursor-pointer
                                 hover:scale-110 active:scale-95"
                                            title="History"
                                        >
                                            <i className="fa-solid fa-clock-rotate-left text-sm"></i>
                                        </button>
                                        <button
                                            onClick={() => openEdit(cat)}
                                            className="w-9 h-9 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-600
                                 inline-flex items-center justify-center transition cursor-pointer
                                 hover:scale-110 active:scale-95"
                                            title="Edit"
                                        >
                                            <i className="fa-solid fa-pen text-sm"></i>
                                        </button>
                                        <button
                                            onClick={() => askDelete(cat)}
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
                {!loading && categories.length > 0 && (
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-6 px-2 bg-[var(--background-color)] py-3 rounded-xl shadow-sm">
                        <div className="text-xs">
                            Showing <span>{total === 0 ? 0 : (page - 1) * limit + 1}</span> –{' '}
                            <span>{Math.min(page * limit, total)}</span> of <span>{total}</span>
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
                                    className={`w-8 h-8 rounded-lg text-xs transition ${n === page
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
                size="md"
                fitScreen
            >
                <div className="flex items-center justify-between px-5 sm:px-6 py-3 shrink-0 bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)]">
                    <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
                        <span className="w-8 h-8 rounded-lg bg-[var(--background-color)] flex items-center justify-center">
                            <i className={`fa-solid ${formModal.editId ? 'fa-tag' : 'fa-plus'}`}></i>
                        </span>
                        {formModal.editId ? 'Edit Category' : 'Create Category'}
                    </h2>
                    <button
                        onClick={() => !submitting && setFormModal({ open: false, editId: null })}
                        className="w-8 h-8 rounded-lg hover:bg-[var(--background-color)] flex items-center justify-center transition"
                    >
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 bg-[var(--background-color)] text-[var(--text-color)] rounded-b-2xl">
                    <div className="overflow-y-auto px-5 sm:px-6 py-4 flex-1">
                        <div className="grid grid-cols-1 gap-4">
                            <Field error={errors.name}>
                                <label>Name</label>
                                <input
                                    value={form.name}
                                    onChange={e => setForm({ ...form, name: e.target.value })}
                                    className={input(errors.name)}
                                    placeholder="e.g. Electronics"
                                    maxLength={100}
                                />
                            </Field>

                            <Field>
                                <label>Description</label>
                                <textarea
                                    rows="4"
                                    value={form.description}
                                    onChange={e => setForm({ ...form, description: e.target.value })}
                                    className={input()}
                                    placeholder="Optional description for this category"
                                />
                            </Field>
                        </div>
                    </div>

                    <div className="flex items-center justify-end gap-3 px-5 sm:px-6 py-3 bg-[var(--background-color)] shrink-0">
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
                                <div className="w-16 h-16 rounded-xl bg-white/20 border-2 border-white/60
                                flex items-center justify-center text-2xl font-bold">
                                    {initials(detailModal.data.name)}
                                </div>
                                <div>
                                    <h3 className="text-lg font-bold">{detailModal.data.name}</h3>
                                    <p className="text-xs opacity-80 mt-1">
                                        Category #{detailModal.data.id}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm bg-[var(--background-color)]">
                            <div className="sm:col-span-2">
                                <div className="text-xs uppercase mb-1">
                                    <i className="fa-solid fa-align-left mr-1"></i>Description
                                </div>
                                <div className="font-medium break-words">
                                    {detailModal.data.description || '—'}
                                </div>
                            </div>

                            <div>
                                <div className="text-xs  mb-1">
                                    <i className="fa-solid fa-user mr-1"></i>Created by
                                </div>
                                <div className="flex items-center gap-2 font-medium">
                                    <Avatar
                                        imagePath={detailModal.data.created_by_image}
                                        name={detailModal.data.created_by_name || detailModal.data.created_by_username}
                                        initials={initials}
                                        size="w-8 h-8 rounded-full text-xs"
                                    />
                                    <span>{detailModal.data.created_by_name || detailModal.data.created_by_username || '—'}</span>
                                </div>
                            </div>

                            <div>
                                <div className="text-xs  mb-1">
                                    <i className="fa-solid fa-user-pen mr-1"></i>Last updated by
                                </div>
                                <div className="flex items-center gap-2 font-medium">
                                    <Avatar
                                        imagePath={detailModal.data.updated_by_image}
                                        name={detailModal.data.updated_by_name}
                                        initials={initials}
                                        size="w-8 h-8 rounded-full text-xs"
                                    />
                                    <span>{detailModal.data.updated_by_name || '—'}</span>
                                </div>
                            </div>

                            <div>
                                <div className="text-xs mb-1">
                                    <i className="fa-solid fa-calendar-plus mr-1"></i>Created at
                                </div>
                                <div className="font-medium">{fmtDate(detailModal.data.created_at)}</div>
                            </div>
                            <div>
                                <div className="text-xs  mb-1">
                                    <i className="fa-solid fa-calendar-check mr-1"></i>Updated at
                                </div>
                                <div className="font-medium">{fmtDate(detailModal.data.updated_at)}</div>
                            </div>
                        </div>
                    </>
                )}
            </ModalShell>

            {/* ============ HISTORY MODAL ============ */}
            <History_add_category
                open={historyModal.open}
                categoryId={historyModal.id}
                categoryName={historyModal.name}
                onClose={() => setHistoryModal({ open: false, id: null, name: '' })}
                ModalShell={ModalShell}
                fmtDate={fmtDate}
                initials={initials}
            />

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
                    <h3 className="text-lg font-bold">Delete Category?</h3>
                    <p className="text-sm mt-2">
                        Are you sure you want to delete <span className="font-bold">{confirmModal.name}</span>?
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
        @keyframes timelineIn {
          from { opacity: 0; transform: translateX(-8px); }
          to   { opacity: 1; transform: translateX(0); }
        }
      `}</style>
        </div>
    );
}

// ================= Shared Avatar =================
export function Avatar({ imagePath, name, initials, size = 'w-8 h-8 rounded-full text-xs', className = '' }) {
    const [failed, setFailed] = React.useState(false);
    const url = buildImageUrl(imagePath);
    const showInitials = !url || failed;
    return (
        <div className={`relative ${size} shrink-0 ${className}`}>
            {url && !failed && (
                <img
                    src={url}
                    alt={name || ''}
                    onError={() => setFailed(true)}
                    className={`${size} object-cover border border-white shadow-sm`}
                />
            )}
            {showInitials && (
                <div className={`${size} bg-[var(--second-background-color)] flex items-center justify-center font-bold`}>
                    {initials ? initials(name) : (name || '?').charAt(0).toUpperCase()}
                </div>
            )}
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
        sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl', xl: 'max-w-4xl',
    }[size] || 'max-w-lg';

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
            style={{ animation: 'overlayFade 200ms ease-out' }}>
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                onClick={() => !hideClose && onClose?.()} />
            <div className={`relative bg-white rounded-2xl shadow-2xl w-full ${sizeClass}
                       flex flex-col overflow-hidden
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