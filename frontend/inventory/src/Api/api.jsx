import { API_BASE_URL } from '../config/api';

const BASE_URL = `${API_BASE_URL}/api/accounts`;

const handle = async (res) => {
  let data;
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) throw new Error(data.message || data.error || `Request failed (${res.status})`);
  return data;
};

export const api = {
  list: ({ page = 1, limit = 10, search = '' } = {}) => {
    const qs = new URLSearchParams({ page, limit, search }).toString();
    return fetch(`${BASE_URL}?${qs}`).then(handle);
  },
  getOne:  (id)     => fetch(`${BASE_URL}/${id}`).then(handle),
  getQr:   (id)     => fetch(`${BASE_URL}/${id}/qr`).then(handle),
  create:  (fd)     => fetch(BASE_URL,            { method: 'POST',   body: fd }).then(handle),
  update:  (id, fd) => fetch(`${BASE_URL}/${id}`, { method: 'PUT',    body: fd }).then(handle),
  remove:  (id)     => fetch(`${BASE_URL}/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
  }).then(handle),
  toggle:  (id)     => fetch(`${BASE_URL}/${id}/toggle`, { method: 'PATCH' }).then(handle),
  regenerateQr: (id) =>
    fetch(`${BASE_URL}/${id}/regenerate-qr`, { method: 'POST' }).then(handle),
  qrLogin: (token)  =>
    fetch(`${BASE_URL}/qr-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    }).then(handle),
};

export default api;