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
const CACHE_PREFIX = 'classroom-items:';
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
function requireRoleOrMenuPermission(db, menuKey, ...allowed) {
    const norm = allowed.map(r => String(r).toLowerCase());
    return async (req, res, next) => {
        const role = String(req.auth?.role || '').toLowerCase();
        if (norm.includes(role)) return next();

        try {
            const [rows] = await db.query(
                'SELECT 1 FROM account_menu_permissions WHERE account_id = ? AND menu_key = ? LIMIT 1',
                [req.auth.id, menuKey]
            );
            if (!rows.length) {
                return res.status(403).json({ success: false, message: 'No permission' });
            }
            next();
        } catch (err) {
            console.error('[classroom-item/authorization]', err);
            res.status(500).json({ success: false, message: 'Failed to verify classroom item permissions' });
        }
    };
}
function safeJsonParse(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'object') return v;
    try { return JSON.parse(v); } catch { return v; }
}

module.exports = (db) => {
    if (!db || typeof db.query !== 'function') throw new Error('[classroom_item] db is undefined.');

    const router = express.Router();
    router.use(requireAuth);

    // GET /api/classroom-items/:id
    router.get('/:id', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const cached = cache.get(ITEM_KEY(id));
            if (cached) return res.json({ success: true, data: cached, cached: true });

            const [rows] = await db.query(
                `SELECT ci.*,
                        c.class_name AS classroom_name, c.year AS classroom_year,
                        u.fullname AS issued_by_name, u.username AS issued_by_username,
                        u.profile_image AS issued_by_image
                 FROM classroom_items ci
                 LEFT JOIN classrooms c ON c.id = ci.classroom_id
                 LEFT JOIN accounts u ON u.id = ci.issued_by
                 WHERE ci.id = ? LIMIT 1`, [id]
            );
            if (!rows.length) return res.status(404).json({ success: false, message: 'Classroom item not found' });

            const [items] = await db.query(
                `SELECT cil.id, cil.stationary_id, cil.name, cil.barcode, cil.sku,
                        COALESCE(cil.unit, s.unit) AS unit,
                        cil.price_per_unit, cil.quantity, cil.total_price, cil.image,
                        s.quantity AS current_stock
                 FROM classroom_item_lines cil
                 LEFT JOIN stationary s ON s.id = cil.stationary_id
                 WHERE cil.classroom_item_id = ?
                 ORDER BY cil.id ASC`, [id]
            );

            const full = { ...rows[0], items };
            cache.set(ITEM_KEY(id), full);
            res.json({ success: true, data: full });
        } catch (err) {
            console.error('[classroom-items/get]', err);
            res.status(500).json({ success: false, message: 'Failed to load classroom item' });
        }
    });

    // GET /api/classroom-items/:id/history
    router.get('/:id/history', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const [rows] = await db.query(
                `SELECT h.id, h.classroom_item_id, h.action, h.changes, h.created_at,
                        h.changed_by,
                        a.fullname AS changed_by_name,
                        a.username AS changed_by_username,
                        a.role AS changed_by_role,
                        a.profile_image AS changed_by_image
                 FROM classroom_item_history h
                 LEFT JOIN accounts a ON a.id = h.changed_by
                 WHERE h.classroom_item_id = ?
                 ORDER BY h.created_at DESC`, [id]
            );
            res.json({
                success: true,
                data: rows.map(r => ({ ...r, changes: safeJsonParse(r.changes) })),
            });
        } catch (err) {
            console.error('[classroom-items/history]', err);
            res.status(500).json({ success: false, message: 'Failed to load history' });
        }
    });

    // POST /api/classroom-items
    router.post('/', requireRoleOrMenuPermission(db, 'classroom_item', 'admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        const conn = await db.getConnection();
        try {
            const { classroom_id, notes, items } = req.body || {};

            if (!classroom_id) return res.status(400).json({ success: false, message: 'Classroom is required' });
            if (!Array.isArray(items) || items.length === 0) {
                return res.status(400).json({ success: false, message: 'At least one item is required' });
            }

            const [clsRows] = await conn.query(
                'SELECT id, class_name, year FROM classrooms WHERE id = ? LIMIT 1', [classroom_id]
            );
            if (!clsRows.length) return res.status(404).json({ success: false, message: 'Classroom not found' });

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

                // Deduct stock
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
                `INSERT INTO classroom_items (classroom_id, total_items, total_price, notes, issued_by)
                 VALUES (?, ?, ?, ?, ?)`,
                [classroom_id, totalItems, totalPrice, notes || null, req.auth.id]
            );
            const classroomItemId = result.insertId;

            for (const p of preparedItems) {
                await conn.query(
                    `INSERT INTO classroom_item_lines
                        (classroom_item_id, stationary_id, name, barcode, sku, unit, price_per_unit, quantity, total_price, image)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [classroomItemId, p.stationary_id, p.name, p.barcode, p.sku, p.unit,
                        p.price_per_unit, p.quantity, p.total_price, p.image]
                );
            }

            await conn.query(
                `INSERT INTO classroom_item_history (classroom_item_id, action, changed_by, changes, created_at)
                 VALUES (?, 'create', ?, ?, NOW())`,
                [classroomItemId, req.auth.id, JSON.stringify({
                    classroom_id,
                    classroom_name: clsRows[0].class_name,
                    classroom_year: clsRows[0].year,
                    total_items: totalItems,
                    total_price: totalPrice,
                    notes: notes || null,
                    items: preparedItems,
                })]
            );

            await conn.commit();
            cache.invalidatePrefix(CACHE_PREFIX);
            invalidateStationaryCache();

            const [newRows] = await db.query(
                `SELECT ci.*, c.class_name AS classroom_name, c.year AS classroom_year,
                        u.fullname AS issued_by_name, u.username AS issued_by_username
                 FROM classroom_items ci
                 LEFT JOIN classrooms c ON c.id = ci.classroom_id
                 LEFT JOIN accounts u ON u.id = ci.issued_by
                 WHERE ci.id = ?`, [classroomItemId]
            );

            res.status(201).json({ success: true, message: 'Items added to classroom', data: newRows[0] });
        } catch (err) {
            try { await conn.rollback(); } catch { }
            console.error('[classroom-items/create]', err);
            res.status(500).json({ success: false, message: 'Failed to add items' });
        } finally {
            conn.release();
        }
    });

    // PUT /api/classroom-items/:id
    router.put('/:id', requireRoleOrMenuPermission(db, 'classroom_item', 'admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        let conn;
        try {
            const id = parseInt(req.params.id, 10);
            const classroomId = parseInt(req.body?.classroom_id, 10);
            const notes = req.body?.notes;
            const items = req.body?.items;

            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });
            if (!classroomId) return res.status(400).json({ success: false, message: 'Classroom is required' });
            if (!Array.isArray(items) || items.length === 0) {
                return res.status(400).json({ success: false, message: 'At least one item is required' });
            }

            const requestedItems = [];
            const requestedIds = new Set();
            for (const item of items) {
                const stationaryId = parseInt(item.stationary_id, 10);
                const quantity = parseInt(item.quantity, 10);
                if (!stationaryId || !quantity || quantity <= 0 || requestedIds.has(stationaryId)) {
                    return res.status(400).json({ success: false, message: 'Invalid or duplicate item or quantity' });
                }
                requestedIds.add(stationaryId);
                requestedItems.push({ stationary_id: stationaryId, quantity });
            }

            conn = await db.getConnection();
            await conn.beginTransaction();

            const [existingRows] = await conn.query(
                'SELECT * FROM classroom_items WHERE id = ? LIMIT 1 FOR UPDATE', [id]
            );
            if (!existingRows.length) {
                await conn.rollback();
                return res.status(404).json({ success: false, message: 'Classroom item not found' });
            }
            const existing = existingRows[0];

            const [classrooms] = await conn.query(
                'SELECT id, class_name, year FROM classrooms WHERE id = ? LIMIT 1', [classroomId]
            );
            if (!classrooms.length) {
                await conn.rollback();
                return res.status(404).json({ success: false, message: 'Classroom not found' });
            }

            const [oldItems] = await conn.query(
                'SELECT * FROM classroom_item_lines WHERE classroom_item_id = ? ORDER BY id ASC FOR UPDATE',
                [id]
            );
            const oldQuantities = new Map();
            for (const oldItem of oldItems) {
                if (!oldItem.stationary_id) continue;
                const key = Number(oldItem.stationary_id);
                oldQuantities.set(key, (oldQuantities.get(key) || 0) + Number(oldItem.quantity));
            }

            const stockIds = [...new Set([...oldQuantities.keys(), ...requestedIds])].sort((a, b) => a - b);
            const placeholders = stockIds.map(() => '?').join(', ');
            const [stockRows] = await conn.query(
                `SELECT id, name, barcode, sku, unit, price_per_unit, quantity, image
                 FROM stationary WHERE id IN (${placeholders}) ORDER BY id FOR UPDATE`,
                stockIds
            );
            const stockById = new Map(stockRows.map(row => [Number(row.id), row]));
            for (const stationaryId of requestedIds) {
                if (!stockById.has(stationaryId)) {
                    await conn.rollback();
                    return res.status(404).json({
                        success: false,
                        message: `Stationary #${stationaryId} not found`,
                    });
                }
            }

            const preparedItems = [];
            let totalItems = 0;
            let totalPrice = 0;
            const requestedQuantities = new Map(requestedItems.map(item => [
                item.stationary_id, item.quantity,
            ]));

            for (const stock of stockRows) {
                const stationaryId = Number(stock.id);
                const nextQuantity = Number(stock.quantity)
                    + (oldQuantities.get(stationaryId) || 0)
                    - (requestedQuantities.get(stationaryId) || 0);
                if (nextQuantity < 0) {
                    await conn.rollback();
                    return res.status(400).json({
                        success: false,
                        message: `Not enough stock for "${stock.name}". Available: ${Number(stock.quantity) + (oldQuantities.get(stationaryId) || 0)}, requested: ${requestedQuantities.get(stationaryId) || 0}`,
                    });
                }

                const unitPrice = Number(stock.price_per_unit);
                await conn.query(
                    'UPDATE stationary SET quantity = ?, total_price = ?, updated_by = ?, updated_at = NOW() WHERE id = ?',
                    [nextQuantity, +(unitPrice * nextQuantity).toFixed(2), req.auth.id, stationaryId]
                );
            }

            for (const item of requestedItems) {
                const stock = stockById.get(item.stationary_id);
                const unitPrice = Number(stock.price_per_unit);
                const lineTotal = +(unitPrice * item.quantity).toFixed(2);
                preparedItems.push({
                    stationary_id: stock.id,
                    name: stock.name,
                    barcode: stock.barcode,
                    sku: stock.sku,
                    unit: stock.unit,
                    price_per_unit: unitPrice,
                    quantity: item.quantity,
                    total_price: lineTotal,
                    image: stock.image,
                });
                totalItems += item.quantity;
                totalPrice += lineTotal;
            }
            totalPrice = +totalPrice.toFixed(2);

            await conn.query(
                `UPDATE classroom_items
                 SET classroom_id = ?, total_items = ?, total_price = ?, notes = ?, issued_by = ?, updated_at = NOW()
                 WHERE id = ?`,
                [classroomId, totalItems, totalPrice, notes || null, req.auth.id, id]
            );
            await conn.query('DELETE FROM classroom_item_lines WHERE classroom_item_id = ?', [id]);
            for (const item of preparedItems) {
                await conn.query(
                    `INSERT INTO classroom_item_lines
                        (classroom_item_id, stationary_id, name, barcode, sku, unit, price_per_unit, quantity, total_price, image)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [id, item.stationary_id, item.name, item.barcode, item.sku, item.unit,
                        item.price_per_unit, item.quantity, item.total_price, item.image]
                );
            }

            await conn.query(
                `INSERT INTO classroom_item_history (classroom_item_id, action, changed_by, changes, created_at)
                 VALUES (?, 'update', ?, ?, NOW())`,
                [id, req.auth.id, JSON.stringify({
                    classroom_id: { from: existing.classroom_id, to: classroomId },
                    total_items: { from: Number(existing.total_items), to: totalItems },
                    total_price: { from: Number(existing.total_price), to: totalPrice },
                    notes: { from: existing.notes, to: notes || null },
                    items: {
                        from: oldItems.map(item => ({
                            name: item.name,
                            unit: item.unit,
                            quantity: Number(item.quantity),
                            total_price: Number(item.total_price),
                        })),
                        to: preparedItems.map(item => ({
                            name: item.name,
                            unit: item.unit,
                            quantity: item.quantity,
                            total_price: item.total_price,
                        })),
                    },
                })]
            );

            await conn.commit();
            cache.invalidatePrefix(CACHE_PREFIX);
            invalidateStationaryCache();

            const [updatedRows] = await db.query(
                `SELECT ci.*, c.class_name AS classroom_name, c.year AS classroom_year,
                        u.fullname AS issued_by_name, u.username AS issued_by_username
                 FROM classroom_items ci
                 LEFT JOIN classrooms c ON c.id = ci.classroom_id
                 LEFT JOIN accounts u ON u.id = ci.issued_by
                 WHERE ci.id = ?`,
                [id]
            );
            res.json({ success: true, message: 'Classroom items updated', data: updatedRows[0] });
        } catch (err) {
            if (conn) {
                try { await conn.rollback(); } catch { }
            }
            console.error('[classroom-items/update]', err);
            res.status(500).json({ success: false, message: 'Failed to update classroom items' });
        } finally {
            if (conn) conn.release();
        }
    });

    // DELETE /api/classroom-items/:id (restores stock)
    router.delete('/:id', requireRoleOrMenuPermission(db, 'classroom_item', 'admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        let conn;
        try {
            conn = await db.getConnection();
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const [existing] = await conn.query(
                `SELECT ci.*, c.class_name AS classroom_name
                 FROM classroom_items ci
                 LEFT JOIN classrooms c ON c.id = ci.classroom_id
                 WHERE ci.id = ? LIMIT 1`,
                [id],
            );
            if (!existing.length) return res.status(404).json({ success: false, message: 'Classroom item not found' });

            const [items] = await conn.query(
                'SELECT stationary_id, name, unit, quantity FROM classroom_item_lines WHERE classroom_item_id = ?', [id]
            );

            await conn.beginTransaction();

            // Restore stock — skip items whose stationary was deleted
            for (const it of items) {
                if (!it.stationary_id) continue;
                const [sRows] = await conn.query(
                    'SELECT price_per_unit, quantity FROM stationary WHERE id = ? FOR UPDATE',
                    [it.stationary_id]
                );
                if (!sRows.length) continue;
                const cur = sRows[0];
                const newQty = Number(cur.quantity) + Number(it.quantity);
                const newTotal = +(Number(cur.price_per_unit) * newQty).toFixed(2);
                await conn.query(
                    'UPDATE stationary SET quantity = ?, total_price = ?, updated_by = ?, updated_at = NOW() WHERE id = ?',
                    [newQty, newTotal, req.auth.id, it.stationary_id]
                );
            }

            // History BEFORE parent delete
            await conn.query(
                `INSERT INTO classroom_item_history (classroom_item_id, action, changed_by, changes, created_at)
                 VALUES (?, 'delete', ?, ?, NOW())`,
                [id, req.auth.id, JSON.stringify({
                    classroom_id: existing[0].classroom_id,
                    total_items: existing[0].total_items,
                    total_price: Number(existing[0].total_price),
                    notes: existing[0].notes,
                    restored_items: items,
                })]
            );
            await recordDeleteHistory(conn, req, {
                itemType: 'Classroom inventory',
                itemId: id,
                itemName: existing[0].classroom_name
                    ? `Inventory for ${existing[0].classroom_name}`
                    : `Classroom inventory #${id}`,
                details: {
                    classroom_id: existing[0].classroom_id,
                    classroom_name: existing[0].classroom_name,
                    total_items: existing[0].total_items,
                    total_price: Number(existing[0].total_price),
                    restored_items: items,
                },
            });

            await conn.query('DELETE FROM classroom_item_lines WHERE classroom_item_id = ?', [id]);
            await conn.query('DELETE FROM classroom_items WHERE id = ?', [id]);

            await conn.commit();
            cache.invalidatePrefix(CACHE_PREFIX);
            invalidateStationaryCache();
            res.json({ success: true, message: 'Classroom items deleted & stock restored' });
        } catch (err) {
            try { await conn.rollback(); } catch { }
            console.error('[classroom-items/delete]', err);
            res.status(500).json({ success: false, message: 'Failed to delete classroom items' });
        } finally {
            if (conn) conn.release();
        }
    });

    // GET /api/classroom-items
    router.get('/', async (req, res) => {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 9));
            const offset = (page - 1) * limit;
            const search = String(req.query.search || '').trim();
            const classroomId = parseInt(req.query.classroom_id, 10) || null;
            const requestedYear = parseInt(req.query.year, 10);
            const year = Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 2100
                ? requestedYear
                : null;

            const cacheKey = LIST_KEY({ page, limit, search, classroomId, year });
            const cached = cache.get(cacheKey);
            if (cached) return res.json({ success: true, ...cached, cached: true });

            const where = [], params = [];
            if (search) {
                where.push(`(c.class_name LIKE ? OR CAST(c.year AS CHAR) LIKE ? OR ci.notes LIKE ? OR u.fullname LIKE ? OR u.username LIKE ?)`);
                const like = `%${search}%`;
                params.push(like, like, like, like, like);
            }
            if (classroomId) { where.push('ci.classroom_id = ?'); params.push(classroomId); }
            if (year) { where.push('c.year = ?'); params.push(year); }      // ⬅ NEW
            const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

            const [[{ total }]] = await db.query(
                `SELECT COUNT(*) AS total FROM classroom_items ci
             LEFT JOIN classrooms c ON c.id = ci.classroom_id
             LEFT JOIN accounts u ON u.id = ci.issued_by
             ${whereSql}`, params
            );

            const [rows] = await db.query(
                `SELECT ci.id, ci.classroom_id, ci.total_items, ci.total_price,
                    ci.notes, ci.issued_by, ci.created_at, ci.updated_at,
                    c.class_name AS classroom_name, c.year AS classroom_year,
                    u.fullname AS issued_by_name, u.username AS issued_by_username,
                    u.profile_image AS issued_by_image
             FROM classroom_items ci
             LEFT JOIN classrooms c ON c.id = ci.classroom_id
             LEFT JOIN accounts u ON u.id = ci.issued_by
             ${whereSql}
             ORDER BY c.year DESC, ci.created_at DESC
             LIMIT ? OFFSET ?`,
                [...params, limit, offset]
            );

            const payload = { data: rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
            cache.set(cacheKey, payload);
            res.json({ success: true, ...payload });
        } catch (err) {
            console.error('[classroom-items/list]', err);
            res.status(500).json({ success: false, message: 'Failed to load classroom items' });
        }
    });

    return router;
};

module.exports.cache = cache;