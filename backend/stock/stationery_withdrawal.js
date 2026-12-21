const express = require('express');
const jwt = require('jsonwebtoken');
const { invalidateStationaryCache } = require('../Config/stationary_cache');
require('dotenv').config();
const { recordDeleteHistory } = require('../Components/delete_history');

const JWT_SECRET = process.env.JWT_SECRET;

// ---- Simple cache ----
class SimpleCache {
    constructor(ttl = 60_000) { this.store = new Map(); this.ttl = ttl; }
    get(k) {
        const e = this.store.get(k); if (!e) return null;
        if (Date.now() > e.expiresAt) { this.store.delete(k); return null; } return e.value;
    }
    set(k, v, ttl = this.ttl) { this.store.set(k, { value: v, expiresAt: Date.now() + ttl }); }
    invalidatePrefix(p) { for (const k of this.store.keys()) if (k.startsWith(p)) this.store.delete(k); }
}
const cache = new SimpleCache();
const CACHE_PREFIX = 'withdrawals:';
const LIST_KEY = (p) => `${CACHE_PREFIX}list:${JSON.stringify(p)}`;
const ITEM_KEY = (id) => `${CACHE_PREFIX}item:${id}`;

// ---- Auth ----
function requireAuth(req, res, next) {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    if (!token) return res.status(401).json({ success: false, message: 'Not authenticated' });
    try { req.auth = jwt.verify(token, JWT_SECRET); next(); }
    catch { return res.status(401).json({ success: false, message: 'Invalid or expired token' }); }
}
function requireRole(...allowed) {
    const norm = allowed.map(r => String(r).toLowerCase());
    return (req, res, next) => {
        const role = String(req.auth?.role || '').toLowerCase();
        if (!norm.includes(role)) return res.status(403).json({ success: false, message: 'No permission' });
        next();
    };
}
function safeJsonParse(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'object') return v;
    try { return JSON.parse(v); } catch { return v; }
}

module.exports = (db) => {
    if (!db || typeof db.query !== 'function') throw new Error('[stationery_withdrawal] db is undefined.');

    const router = express.Router();
    router.use(requireAuth);

    // GET /api/withdrawals
    router.get('/', async (req, res) => {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 9));
            const offset = (page - 1) * limit;
            const search = String(req.query.search || '').trim();
            const departmentId = parseInt(req.query.department_id, 10) || null;

            const cacheKey = LIST_KEY({ page, limit, search, departmentId });
            const cached = cache.get(cacheKey);
            if (cached) return res.json({ success: true, ...cached, cached: true });

            const where = [], params = [];
            if (search) {
                where.push(`(w.notes LIKE ? OR a.fullname LIKE ? OR a.username LIKE ? OR d.name LIKE ?)`);
                const like = `%${search}%`;
                params.push(like, like, like, like);
            }
            if (departmentId) { where.push('w.department_id = ?'); params.push(departmentId); }
            const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

            const [[{ total }]] = await db.query(
                `SELECT COUNT(*) AS total FROM withdrawals w
                 LEFT JOIN accounts a ON a.id = w.account_id
                 LEFT JOIN departments d ON d.id = w.department_id
                 ${whereSql}`, params
            );

            const [rows] = await db.query(
                `SELECT w.id, w.account_id, w.department_id, w.total_items, w.total_price,
                        w.notes, w.withdrawn_by, w.created_at, w.updated_at,
                        a.fullname AS account_name, a.username AS account_username,
                        a.profile_image AS account_image, a.role AS account_role,
                        d.name AS department_name,
                        u.fullname AS withdrawn_by_name, u.username AS withdrawn_by_username,
                        u.profile_image AS withdrawn_by_image
                 FROM withdrawals w
                 LEFT JOIN accounts a ON a.id = w.account_id
                 LEFT JOIN departments d ON d.id = w.department_id
                 LEFT JOIN accounts u ON u.id = w.withdrawn_by
                 ${whereSql}
                 ORDER BY w.created_at DESC
                 LIMIT ? OFFSET ?`,
                [...params, limit, offset]
            );

            const payload = { data: rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
            cache.set(cacheKey, payload);
            res.json({ success: true, ...payload });
        } catch (err) {
            console.error('[withdrawals/list]', err);
            res.status(500).json({ success: false, message: 'Failed to load withdrawals' });
        }
    });

    // GET /api/withdrawals/:id
    router.get('/:id', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const cached = cache.get(ITEM_KEY(id));
            if (cached) return res.json({ success: true, data: cached, cached: true });

            const [rows] = await db.query(
                `SELECT w.*,
                        a.fullname AS account_name, a.username AS account_username,
                        a.profile_image AS account_image, a.role AS account_role,
                        a.email AS account_email, a.phone_number AS account_phone,
                        d.name AS department_name,
                        u.fullname AS withdrawn_by_name, u.username AS withdrawn_by_username,
                        u.profile_image AS withdrawn_by_image
                 FROM withdrawals w
                 LEFT JOIN accounts a ON a.id = w.account_id
                 LEFT JOIN departments d ON d.id = w.department_id
                 LEFT JOIN accounts u ON u.id = w.withdrawn_by
                 WHERE w.id = ? LIMIT 1`, [id]
            );
            if (!rows.length) return res.status(404).json({ success: false, message: 'Withdrawal not found' });

            const [items] = await db.query(
                `SELECT wi.id, wi.stationary_id, wi.name, wi.barcode, wi.sku,
                        COALESCE(wi.unit, s.unit) AS unit,
                        wi.price_per_unit, wi.quantity, wi.total_price, wi.image,
                        s.quantity AS current_stock, c.name AS category_name
                 FROM withdrawal_items wi
                 LEFT JOIN stationary s ON s.id = wi.stationary_id
                 LEFT JOIN categories c ON c.id = s.category_id
                 WHERE wi.withdrawal_id = ?
                 ORDER BY wi.id ASC`, [id]
            );

            const full = { ...rows[0], items };
            cache.set(ITEM_KEY(id), full);
            res.json({ success: true, data: full });
        } catch (err) {
            console.error('[withdrawals/get]', err);
            res.status(500).json({ success: false, message: 'Failed to load withdrawal' });
        }
    });

    // GET /api/withdrawals/:id/history
    router.get('/:id/history', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const [rows] = await db.query(
                `SELECT h.id, h.withdrawal_id, h.action, h.changes, h.created_at,
                        h.changed_by,
                        a.fullname AS changed_by_name,
                        a.username AS changed_by_username,
                        a.role AS changed_by_role,
                        a.profile_image AS changed_by_image
                 FROM withdrawal_history h
                 LEFT JOIN accounts a ON a.id = h.changed_by
                 WHERE h.withdrawal_id = ?
                 ORDER BY h.created_at DESC`, [id]
            );
            res.json({
                success: true,
                data: rows.map(r => ({ ...r, changes: safeJsonParse(r.changes) })),
            });
        } catch (err) {
            console.error('[withdrawals/history]', err);
            res.status(500).json({ success: false, message: 'Failed to load history' });
        }
    });

    // POST /api/withdrawals
    router.post('/', requireRole('admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        const conn = await db.getConnection();
        try {
            const { account_id, department_id, notes, items } = req.body || {};
            const departmentId = department_id || null;

            if (!account_id) return res.status(400).json({ success: false, message: 'Account is required' });
            if (!Array.isArray(items) || items.length === 0) {
                return res.status(400).json({ success: false, message: 'At least one item is required' });
            }

            const [accRows] = await conn.query(
                'SELECT id, fullname, username FROM accounts WHERE id = ? LIMIT 1',
                [account_id]
            );
            if (!accRows.length) return res.status(404).json({ success: false, message: 'Account not found' });

            if (departmentId) {
                const [deptRows] = await conn.query(
                    'SELECT id, name FROM departments WHERE id = ? LIMIT 1',
                    [departmentId]
                );
                if (!deptRows.length) return res.status(404).json({ success: false, message: 'Department not found' });
            }

            await conn.beginTransaction();

            let totalItems = 0;
            let totalPrice = 0;
            const preparedItems = [];

            for (const it of items) {
                const sid = parseInt(it.stationary_id, 10);
                const qty = parseInt(it.quantity, 10);
                if (!sid || !qty || qty <= 0) {
                    await conn.rollback();
                    return res.status(400).json({ success: false, message: 'Invalid item or quantity' });
                }

                const [sRows] = await conn.query(
                    'SELECT id, name, barcode, sku, unit, price_per_unit, quantity, image FROM stationary WHERE id = ? FOR UPDATE',
                    [sid]
                );
                if (!sRows.length) {
                    await conn.rollback();
                    return res.status(404).json({ success: false, message: `Stationary #${sid} not found` });
                }
                const st = sRows[0];
                const available = Number(st.quantity);
                if (qty > available) {
                    await conn.rollback();
                    return res.status(400).json({
                        success: false,
                        message: `Not enough stock for "${st.name}". Available: ${available}, requested: ${qty}`,
                    });
                }

                const unitPrice = Number(st.price_per_unit);
                const lineTotal = +(unitPrice * qty).toFixed(2);

                const newQty = available - qty;
                const newStationaryTotal = +(unitPrice * newQty).toFixed(2);
                await conn.query(
                    'UPDATE stationary SET quantity = ?, total_price = ?, updated_by = ?, updated_at = NOW() WHERE id = ?',
                    [newQty, newStationaryTotal, req.auth.id, sid]
                );

                preparedItems.push({
                    stationary_id: st.id,
                    name: st.name,
                    barcode: st.barcode,
                    sku: st.sku,
                    unit: st.unit,
                    price_per_unit: unitPrice,
                    quantity: qty,
                    total_price: lineTotal,
                    image: st.image,
                });

                totalItems += qty;
                totalPrice += lineTotal;
            }

            totalPrice = +totalPrice.toFixed(2);

            const [result] = await conn.query(
                `INSERT INTO withdrawals (account_id, department_id, total_items, total_price, notes, withdrawn_by)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [account_id, departmentId, totalItems, totalPrice, notes || null, req.auth.id]
            );
            const withdrawalId = result.insertId;

            for (const p of preparedItems) {
                await conn.query(
                    `INSERT INTO withdrawal_items
                        (withdrawal_id, stationary_id, name, barcode, sku, unit, price_per_unit, quantity, total_price, image)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [withdrawalId, p.stationary_id, p.name, p.barcode, p.sku, p.unit,
                        p.price_per_unit, p.quantity, p.total_price, p.image]
                );
            }

            await conn.query(
                `INSERT INTO withdrawal_history (withdrawal_id, action, changed_by, changes, created_at)
                 VALUES (?, 'create', ?, ?, NOW())`,
                [withdrawalId, req.auth.id, JSON.stringify({
                    account_id, department_id: departmentId, total_items: totalItems, total_price: totalPrice,
                    notes: notes || null, items: preparedItems,
                })]
            );

            await conn.commit();
            cache.invalidatePrefix(CACHE_PREFIX);
            invalidateStationaryCache();

            const [newRows] = await db.query(
                `SELECT w.*, a.fullname AS account_name, a.username AS account_username,
                        d.name AS department_name, u.fullname AS withdrawn_by_name
                 FROM withdrawals w
                 LEFT JOIN accounts a ON a.id = w.account_id
                 LEFT JOIN departments d ON d.id = w.department_id
                 LEFT JOIN accounts u ON u.id = w.withdrawn_by
                 WHERE w.id = ?`, [withdrawalId]
            );

            res.status(201).json({ success: true, message: 'Withdrawal created', data: newRows[0] });
        } catch (err) {
            try { await conn.rollback(); } catch { }
            console.error('[withdrawals/create]', err);
            res.status(500).json({ success: false, message: 'Failed to create withdrawal' });
        } finally {
            conn.release();
        }
    });

    // DELETE /api/withdrawals/:id (restores stock)
    router.delete('/:id', requireRole('admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        let conn;
        try {
            conn = await db.getConnection();
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const [existing] = await conn.query(
                `SELECT w.*, a.fullname AS account_name, d.name AS department_name
                 FROM withdrawals w
                 LEFT JOIN accounts a ON a.id = w.account_id
                 LEFT JOIN departments d ON d.id = w.department_id
                 WHERE w.id = ? LIMIT 1`,
                [id],
            );
            if (!existing.length) return res.status(404).json({ success: false, message: 'Withdrawal not found' });

            const [items] = await conn.query(
                'SELECT stationary_id, name, unit, quantity FROM withdrawal_items WHERE withdrawal_id = ?', [id]
            );

            await conn.beginTransaction();

            // Restore stock — skip items whose stationary was deleted (stationary_id IS NULL)
            for (const it of items) {
                if (!it.stationary_id) continue;
                const [sRows] = await conn.query(
                    'SELECT price_per_unit, quantity FROM stationary WHERE id = ? FOR UPDATE',
                    [it.stationary_id]
                );
                if (!sRows.length) continue; // stationary was deleted elsewhere — safe to skip
                const cur = sRows[0];
                const newQty = Number(cur.quantity) + Number(it.quantity);
                const newTotal = +(Number(cur.price_per_unit) * newQty).toFixed(2);
                await conn.query(
                    'UPDATE stationary SET quantity = ?, total_price = ?, updated_by = ?, updated_at = NOW() WHERE id = ?',
                    [newQty, newTotal, req.auth.id, it.stationary_id]
                );
            }

            // History BEFORE parent delete (so FK on withdrawal_id is still valid)
            await conn.query(
                `INSERT INTO withdrawal_history (withdrawal_id, action, changed_by, changes, created_at)
                 VALUES (?, 'delete', ?, ?, NOW())`,
                [id, req.auth.id, JSON.stringify({
                    account_id: existing[0].account_id,
                    department_id: existing[0].department_id,
                    total_items: existing[0].total_items,
                    total_price: Number(existing[0].total_price),
                    notes: existing[0].notes,
                    restored_items: items,
                })]
            );
            await recordDeleteHistory(conn, req, {
                itemType: 'Withdrawal',
                itemId: id,
                itemName: existing[0].account_name
                    ? `Withdrawal for ${existing[0].account_name}`
                    : `Withdrawal #${id}`,
                details: {
                    account_id: existing[0].account_id,
                    account_name: existing[0].account_name,
                    department_id: existing[0].department_id,
                    department_name: existing[0].department_name,
                    total_items: existing[0].total_items,
                    total_price: Number(existing[0].total_price),
                    restored_items: items,
                },
            });

            await conn.query('DELETE FROM withdrawal_items WHERE withdrawal_id = ?', [id]);
            await conn.query('DELETE FROM withdrawals WHERE id = ?', [id]);

            await conn.commit();
            cache.invalidatePrefix(CACHE_PREFIX);
            invalidateStationaryCache();
            res.json({ success: true, message: 'Withdrawal deleted & stock restored' });
        } catch (err) {
            try { await conn.rollback(); } catch { }
            console.error('[withdrawals/delete]', err);
            res.status(500).json({ success: false, message: 'Failed to delete withdrawal' });
        } finally {
            if (conn) conn.release();
        }
    });

    return router;
};