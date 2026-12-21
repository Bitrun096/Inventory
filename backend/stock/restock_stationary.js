const express = require('express');
const jwt = require('jsonwebtoken');
require('dotenv').config();
const { invalidateStationaryCache } = require('../Config/stationary_cache');

const JWT_SECRET = process.env.JWT_SECRET;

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
function requireRoleOrMenuPermission(db, menuKeys, ...allowed) {
    const roles = allowed.map((role) => String(role).toLowerCase());
    const keys = Array.isArray(menuKeys) ? menuKeys : [menuKeys];
    return async (req, res, next) => {
        const role = String(req.auth?.role || '').toLowerCase();
        if (roles.includes(role)) return next();

        try {
            const placeholders = keys.map(() => '?').join(', ');
            const [rows] = await db.query(
                `SELECT menu_key FROM account_menu_permissions
                 WHERE account_id = ? AND menu_key IN (${placeholders}) LIMIT 1`,
                [req.auth.id, ...keys]
            );
            if (rows.length) return next();
            return res.status(403).json({ success: false, message: 'No permission' });
        } catch (err) {
            console.error('[restock/permission]', err);
            return res.status(500).json({ success: false, message: 'Failed to verify permissions' });
        }
    };
}

const computeTotal = (qty, ppu) => Number((Number(qty) * Number(ppu)).toFixed(2));

module.exports = (db) => {
    if (!db || typeof db.query !== 'function') throw new Error('[restock_stationary] db is undefined.');
    const router = express.Router();
    router.use(requireAuth);

    // Helper: push a notification (never throws)
    async function pushNotification(conn, {
        type, title, message, stationaryId = null, stationaryName = null,
        quantity = null, threshold = null, createdBy = null,
    }) {
        try {
            await conn.query(
                `INSERT INTO notifications
                    (type, title, message, stationary_id, stationary_name,
                     quantity, threshold, created_by, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
                [type, title, message, stationaryId, stationaryName,
                 quantity, threshold, createdBy]
            );
        } catch (e) {
            console.error('[notification] failed:', e.message);
        }
    }

    // GET /api/restock?scope=low|all|out&search=&page=&limit=
    router.get('/', requireRoleOrMenuPermission(
        db,
        ['notification', 'restock_stationary'],
        'admin'
    ), async (req, res) => {
        try {
            const scope  = String(req.query.scope || 'low').toLowerCase();
            const search = String(req.query.search || '').trim();
            const page   = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit  = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 12));
            const offset = (page - 1) * limit;

            const where = [], params = [];
            if (scope === 'low') where.push('s.quantity <= s.low_stock_threshold');
            else if (scope === 'out') where.push('s.quantity = 0');

            if (search) {
                where.push('(s.name LIKE ? OR s.sku LIKE ? OR s.barcode LIKE ?)');
                params.push(`%${search}%`, `%${search}%`, `%${search}%`);
            }
            const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

            const [[{ total }]] = await db.query(
                `SELECT COUNT(*) AS total FROM stationary s ${whereSql}`, params
            );

            const [rows] = await db.query(
                `SELECT s.id, s.name, s.barcode, s.sku, s.unit, s.description,
                        s.price_per_unit, s.quantity, s.low_stock_threshold,
                        s.total_price, s.category_id, s.image,
                        c.name AS category_name,
                        (s.quantity <= s.low_stock_threshold) AS is_low,
                        (s.quantity = 0) AS is_out
                 FROM stationary s
                 LEFT JOIN categories c ON c.id = s.category_id
                 ${whereSql}
                 ORDER BY (s.quantity = 0) DESC, s.quantity ASC, s.name ASC
                 LIMIT ? OFFSET ?`,
                [...params, limit, offset]
            );

            const [[{ low_count }]] = await db.query(
                `SELECT COUNT(*) AS low_count FROM stationary
                 WHERE quantity <= low_stock_threshold AND quantity > 0`
            );
            const [[{ out_count }]] = await db.query(
                `SELECT COUNT(*) AS out_count FROM stationary WHERE quantity = 0`
            );

            res.json({
                success: true,
                data: rows.map(r => ({ ...r, is_low: !!r.is_low, is_out: !!r.is_out })),
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
                summary: { low: low_count, out: out_count, alert: low_count + out_count },
            });
        } catch (err) {
            console.error('[restock/list]', err);
            res.status(500).json({ success: false, message: 'Failed to load restock list' });
        }
    });

    // POST /api/restock/:id   body: { quantity_added, unit_cost? (updates unit price), note? }
    router.post('/:id', requireRoleOrMenuPermission(
        db,
        ['restock_stationary'],
        'admin'
    ), async (req, res) => {
        let conn;
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const qtyAdded = parseInt(req.body?.quantity_added, 10);
            if (isNaN(qtyAdded) || qtyAdded <= 0) {
                return res.status(400).json({ success: false, message: 'Quantity added must be > 0' });
            }
            const unitCostRaw = req.body?.unit_cost;
            const unitCost = unitCostRaw !== undefined && unitCostRaw !== ''
                ? Number(unitCostRaw) : null;
            if (unitCost !== null && (isNaN(unitCost) || unitCost < 0)) {
                return res.status(400).json({ success: false, message: 'Unit price must be >= 0' });
            }
            const note = req.body?.note ? String(req.body.note).trim().slice(0, 255) : null;

            conn = await db.getConnection();
            const [existing] = await conn.query(
                'SELECT * FROM stationary WHERE id = ? LIMIT 1', [id]
            );
            if (!existing.length) {
                return res.status(404).json({ success: false, message: 'Item not found' });
            }
            const before = existing[0];

            const qtyBefore = Number(before.quantity);
            const qtyAfter  = qtyBefore + qtyAdded;
            const ppu       = unitCost !== null ? unitCost : Number(before.price_per_unit);
            const newTotal  = computeTotal(qtyAfter, ppu);
            const threshold = Number(before.low_stock_threshold ?? 5);
            const totalCost = unitCost !== null ? computeTotal(qtyAdded, unitCost) : null;

            await conn.beginTransaction();

            await conn.query(
                `UPDATE stationary
                 SET quantity = ?, price_per_unit = ?, total_price = ?, updated_by = ?, updated_at = NOW()
                 WHERE id = ?`,
                [qtyAfter, ppu, newTotal, req.auth.id, id]
            );

            await conn.query(
                `INSERT INTO restock_history
                    (stationary_id, action, quantity_added, quantity_before, quantity_after,
                     unit, unit_cost, total_cost, note, changed_by, created_at)
                 VALUES (?, 'restock', ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
                [id, qtyAdded, qtyBefore, qtyAfter, before.unit || null, unitCost, totalCost, note, req.auth.id]
            );

            await conn.query(
                `INSERT INTO stationary_history
                    (stationary_id, action, changed_by, changes, created_at)
                 VALUES (?, 'update', ?, ?, NOW())`,
                [id, req.auth.id, JSON.stringify({
                    quantity: { from: qtyBefore, to: qtyAfter },
                    price_per_unit: { from: Number(before.price_per_unit), to: ppu },
                    total_price: { from: Number(before.total_price), to: newTotal },
                    restock: { added: qtyAdded, note: note || undefined },
                })]
            );

            // Auto-resolve low/out notifications for this item
            await conn.query(
                `UPDATE notifications
                 SET is_read = 1
                 WHERE stationary_id = ? AND type IN ('low_stock','out_of_stock') AND is_read = 0`,
                [id]
            );

            if (qtyAfter <= threshold) {
                const isOut = qtyAfter === 0;
                await pushNotification(conn, {
                    type: isOut ? 'out_of_stock' : 'low_stock',
                    title: isOut ? 'Still out of stock' : 'Still low after restock',
                    message: `${before.name} has only ${qtyAfter}${before.unit ? ` ${before.unit}` : ''} left (threshold ${threshold}).`,
                    stationaryId: id, stationaryName: before.name,
                    quantity: qtyAfter, threshold, createdBy: req.auth.id,
                });
            } else {
                await pushNotification(conn, {
                    type: 'restock',
                    title: 'Item restocked',
                    message: `${before.name} restocked: +${qtyAdded}${before.unit ? ` ${before.unit}` : ''} → ${qtyAfter}${before.unit ? ` ${before.unit}` : ''} in stock.`,
                    stationaryId: id, stationaryName: before.name,
                    quantity: qtyAfter, threshold, createdBy: req.auth.id,
                });
            }

            await conn.commit();
            invalidateStationaryCache(id);

            const [rows] = await db.query(
                `SELECT s.*, c.name AS category_name
                 FROM stationary s
                 LEFT JOIN categories c ON c.id = s.category_id
                 WHERE s.id = ?`, [id]
            );

            res.json({
                success: true,
                message: `Restocked ${before.name} (+${qtyAdded})`,
                data: rows[0],
            });
        } catch (err) {
            try { if (conn) await conn.rollback(); } catch { }
            console.error('[restock/add]', err);
            res.status(500).json({ success: false, message: 'Failed to restock item' });
        } finally {
            if (conn) conn.release();
        }
    });

    // GET /api/restock/:id/history
    router.get('/:id/history', requireRoleOrMenuPermission(
        db,
        ['restock_stationary'],
        'admin'
    ), async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const [rows] = await db.query(
                `SELECT r.*, COALESCE(NULLIF(r.unit, ''), s.unit) AS display_unit,
                        a.fullname AS changed_by_name,
                        a.username AS changed_by_username,
                        a.profile_image AS changed_by_image
                 FROM restock_history r
                 LEFT JOIN accounts a ON a.id = r.changed_by
                 LEFT JOIN stationary s ON s.id = r.stationary_id
                 WHERE r.stationary_id = ?
                 ORDER BY r.created_at DESC`, [id]
            );
            res.json({ success: true, data: rows });
        } catch (err) {
            console.error('[restock/history]', err);
            res.status(500).json({ success: false, message: 'Failed to load restock history' });
        }
    });

    // PATCH /api/restock/:id/threshold
    router.patch('/:id/threshold', requireRole('admin', 'manager'), async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            const t  = parseInt(req.body?.low_stock_threshold, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });
            if (isNaN(t) || t < 0) return res.status(400).json({ success: false, message: 'Threshold must be >= 0' });

            const [result] = await db.query(
                'UPDATE stationary SET low_stock_threshold = ? WHERE id = ?', [t, id]
            );
            if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Not found' });
            invalidateStationaryCache(id);
            res.json({ success: true, message: 'Threshold updated' });
        } catch (err) {
            console.error('[restock/threshold]', err);
            res.status(500).json({ success: false, message: 'Failed to update threshold' });
        }
    });

    return router;
};