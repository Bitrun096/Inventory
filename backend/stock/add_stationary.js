const express = require('express');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
require('dotenv').config();
const { recordDeleteHistory } = require('../Components/delete_history');
const { stationaryCache: cache, invalidateStationaryCache } = require('../Config/stationary_cache');

const JWT_SECRET = process.env.JWT_SECRET;

// ---- Cache keys ----
const CACHE_PREFIX = 'stationary:';
const LIST_PREFIX = `${CACHE_PREFIX}list:`;
const ITEM_PREFIX = `${CACHE_PREFIX}item:`;
const LIST_KEY = (p) => `${LIST_PREFIX}${JSON.stringify(p)}`;
const ITEM_KEY = (id) => `${ITEM_PREFIX}${id}`;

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

// ---- Barcode ----
function randomDigits(n) { let s = ''; for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 10); return s; }
function ean13Checksum(d12) {
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += (i % 2 === 0) ? +d12[i] : +d12[i] * 3;
    return (10 - (sum % 10)) % 10;
}
async function generateUniqueBarcode(db) {
    for (let i = 0; i < 20; i++) {
        const base = randomDigits(12);
        const code = base + ean13Checksum(base);
        const [r] = await db.query('SELECT id FROM stationary WHERE barcode = ? LIMIT 1', [code]);
        if (!r.length) return code;
    }
    return `S${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

// ---- Multer ----
const uploadDir = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
    destination: (_q, _f, cb) => cb(null, uploadDir),
    filename: (_q, f, cb) => cb(null, `sta_${Date.now()}_${Math.round(Math.random() * 1e9)}${path.extname(f.originalname).toLowerCase()}`),
});
const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_q, f, cb) => {
        const ok = /image\/(jpeg|png|jpg|gif|webp)/.test(f.mimetype);
        cb(ok ? null : new Error('Only image files'), ok);
    },
});
const parseForm = upload.single('image');

// ---- Compute total ----
const computeTotal = (qty, ppu) => Number((Number(qty) * Number(ppu)).toFixed(2));

module.exports = (db) => {
    if (!db || typeof db.query !== 'function') throw new Error('[add_stationary] db is undefined.');
    const router = express.Router();
    router.use(requireAuth);

    // GET /api/stationary
    router.get('/', async (req, res) => {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 9));
            const offset = (page - 1) * limit;
            const search = String(req.query.search || '').trim();
            const categoryId = parseInt(req.query.category_id, 10) || null;

            const cacheKey = LIST_KEY({ page, limit, search, categoryId });
            const cached = cache.get(cacheKey);
            if (cached) return res.json({ success: true, ...cached, cached: true });

            const where = [], params = [];
            if (search) {
                where.push('(s.name LIKE ? OR s.sku LIKE ? OR s.barcode LIKE ? OR s.description LIKE ?)');
                params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
            }
            if (categoryId) { where.push('s.category_id = ?'); params.push(categoryId); }
            const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

            const [[{ total }]] = await db.query(
                `SELECT COUNT(*) AS total FROM stationary s ${whereSql}`, params
            );

            const [rows] = await db.query(
                `SELECT s.id, s.name, s.barcode, s.sku, s.description,
                        s.unit, s.price_per_unit, s.quantity, s.total_price,
                        s.category_id, s.image,
                        s.created_by, s.updated_by, s.created_at, s.updated_at,
                        c.name AS category_name,
                        creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.profile_image AS created_by_image,
                        updater.fullname AS updated_by_name,
                        updater.username AS updated_by_username,
                        updater.profile_image AS updated_by_image
                 FROM stationary s
                 LEFT JOIN categories c ON c.id = s.category_id
                 LEFT JOIN accounts creator ON creator.id = s.created_by
                 LEFT JOIN accounts updater ON updater.id = s.updated_by
                 ${whereSql}
                 ORDER BY s.created_at DESC
                 LIMIT ? OFFSET ?`,
                [...params, limit, offset]
            );

            const payload = { data: rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
            cache.set(cacheKey, payload);
            res.json({ success: true, ...payload });
        } catch (err) {
            console.error('[stationary/list]', err);
            res.status(500).json({ success: false, message: 'Failed to load stationary' });
        }
    });

    // GET /api/stationary/barcode/:code
    router.get('/barcode/:code', async (req, res) => {
        try {
            const code = String(req.params.code || '').trim();
            if (!code) return res.status(400).json({ success: false, message: 'Barcode required' });

            const [rows] = await db.query(
                `SELECT s.id, s.name, s.barcode, s.sku, s.description,
                        s.unit, s.price_per_unit, s.quantity, s.total_price,
                        s.category_id, s.image, c.name AS category_name
                 FROM stationary s
                 LEFT JOIN categories c ON c.id = s.category_id
                 WHERE s.barcode = ? OR s.sku = ? LIMIT 1`,
                [code, code]
            );
            if (!rows.length) {
                return res.status(404).json({ success: false, message: 'No stationary found for this barcode' });
            }
            res.json({ success: true, data: rows[0] });
        } catch (err) {
            console.error('[stationary/barcode]', err);
            res.status(500).json({ success: false, message: 'Failed to look up barcode' });
        }
    });

    // GET /api/stationary/:id
    router.get('/:id', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const cached = cache.get(ITEM_KEY(id));
            if (cached) return res.json({ success: true, data: cached, cached: true });

            const [rows] = await db.query(
                `SELECT s.*, c.name AS category_name,
                        creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.profile_image AS created_by_image,
                        updater.fullname AS updated_by_name,
                        updater.username AS updated_by_username,
                        updater.profile_image AS updated_by_image
                 FROM stationary s
                 LEFT JOIN categories c ON c.id = s.category_id
                 LEFT JOIN accounts creator ON creator.id = s.created_by
                 LEFT JOIN accounts updater ON updater.id = s.updated_by
                 WHERE s.id = ? LIMIT 1`,
                [id]
            );
            if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });
            cache.set(ITEM_KEY(id), rows[0]);
            res.json({ success: true, data: rows[0] });
        } catch (err) {
            console.error('[stationary/get]', err);
            res.status(500).json({ success: false, message: 'Failed to load' });
        }
    });

    // GET /api/stationary/:id/history
    router.get('/:id/history', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const [rows] = await db.query(
                `SELECT h.id, h.stationary_id, h.action, h.changes, h.created_at,
                        h.changed_by,
                        a.fullname       AS changed_by_name,
                        a.username       AS changed_by_username,
                        a.role           AS changed_by_role,
                        a.profile_image  AS changed_by_image
                 FROM stationary_history h
                 LEFT JOIN accounts a ON a.id = h.changed_by
                 WHERE h.stationary_id = ?
                 ORDER BY h.created_at DESC`,
                [id]
            );
            res.json({ success: true, data: rows.map(r => ({ ...r, changes: safeJsonParse(r.changes) })) });
        } catch (err) {
            console.error('[stationary/history]', err);
            res.status(500).json({ success: false, message: 'Failed to load history' });
        }
    });

    // POST /api/stationary
    router.post('/', requireRole('admin', 'manager', 'account manager', 'account_manager'), parseForm, async (req, res) => {
        try {
            const { name, sku, unit, description, price_per_unit, quantity, category_id, barcode } = req.body || {};

            if (!name || !String(name).trim()) return res.status(400).json({ success: false, message: 'Name is required' });
            const cleanName = String(name).trim();
            if (cleanName.length > 150) return res.status(400).json({ success: false, message: 'Name too long' });

            const cleanUnit = unit ? String(unit).trim() : '';
            if (cleanUnit.length > 50) return res.status(400).json({ success: false, message: 'Unit must be 50 characters or fewer' });

            const ppuNum = Number(price_per_unit);
            if (isNaN(ppuNum) || ppuNum < 0) return res.status(400).json({ success: false, message: 'Price per unit must be >= 0' });

            const qtyNum = parseInt(quantity, 10);
            if (isNaN(qtyNum) || qtyNum < 0) return res.status(400).json({ success: false, message: 'Quantity must be >= 0' });

            const totalPrice = computeTotal(qtyNum, ppuNum);

            const cleanSku = sku ? String(sku).trim() : null;
            if (cleanSku) {
                const [d] = await db.query('SELECT id FROM stationary WHERE sku = ? LIMIT 1', [cleanSku]);
                if (d.length) return res.status(409).json({ success: false, message: 'SKU already exists' });
            }

            let cleanBarcode = barcode ? String(barcode).trim() : null;
            if (cleanBarcode) {
                const [d] = await db.query('SELECT id FROM stationary WHERE barcode = ? LIMIT 1', [cleanBarcode]);
                if (d.length) return res.status(409).json({ success: false, message: 'Barcode already exists' });
            } else {
                cleanBarcode = await generateUniqueBarcode(db);
            }

            const catId = category_id ? parseInt(category_id, 10) : null;
            const imagePath = req.file ? `/uploads/${req.file.filename}` : null;

            const [result] = await db.query(
                `INSERT INTO stationary
                    (name, barcode, sku, unit, description, price_per_unit, quantity, total_price,
                     category_id, image, created_by, updated_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [cleanName, cleanBarcode, cleanSku, cleanUnit || null, description || null,
                    ppuNum, qtyNum, totalPrice, catId, imagePath,
                    req.auth.id, req.auth.id]
            );

            await db.query(
                `INSERT INTO stationary_history (stationary_id, action, changed_by, changes, created_at)
                 VALUES (?, 'create', ?, ?, NOW())`,
                [result.insertId, req.auth.id, JSON.stringify({
                    name: cleanName, barcode: cleanBarcode, sku: cleanSku,
                    unit: cleanUnit || null,
                    description: description || null,
                    price_per_unit: ppuNum, quantity: qtyNum, total_price: totalPrice,
                    category_id: catId, image: imagePath,
                })]
            );

            const [rows] = await db.query(
                `SELECT s.*, c.name AS category_name,
                        creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.profile_image AS created_by_image
                 FROM stationary s
                 LEFT JOIN categories c ON c.id = s.category_id
                 LEFT JOIN accounts creator ON creator.id = s.created_by
                 WHERE s.id = ?`,
                [result.insertId]
            );

            invalidateStationaryCache();
            if (rows[0]) cache.set(ITEM_KEY(result.insertId), rows[0]);

            res.status(201).json({ success: true, message: 'Stationary created', data: rows[0] });
        } catch (err) {
            console.error('[stationary/create]', err);
            res.status(500).json({ success: false, message: 'Failed to create stationary' });
        }
    });

    // PUT /api/stationary/:id
    router.put('/:id', requireRole('admin', 'manager', 'account manager', 'account_manager'), parseForm, async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const [existing] = await db.query('SELECT * FROM stationary WHERE id = ? LIMIT 1', [id]);
            if (!existing.length) return res.status(404).json({ success: false, message: 'Not found' });
            const before = existing[0];

            const { name, sku, unit, description, price_per_unit, quantity, category_id, barcode } = req.body || {};
            const fields = [], params = [], changes = {};

            let newPpu = Number(before.price_per_unit);
            let newQty = before.quantity;

            if (name !== undefined) {
                const cn = String(name).trim();
                if (!cn) return res.status(400).json({ success: false, message: 'Name cannot be empty' });
                if (cn !== before.name) changes.name = { from: before.name, to: cn };
                fields.push('name = ?'); params.push(cn);
            }

            if (barcode !== undefined) {
                const cb = String(barcode).trim();
                if (!cb) return res.status(400).json({ success: false, message: 'Barcode cannot be empty' });
                if (cb !== before.barcode) {
                    const [d] = await db.query('SELECT id FROM stationary WHERE barcode = ? AND id != ? LIMIT 1', [cb, id]);
                    if (d.length) return res.status(409).json({ success: false, message: 'Barcode already exists' });
                    changes.barcode = { from: before.barcode, to: cb };
                }
                fields.push('barcode = ?'); params.push(cb);
            }

            if (sku !== undefined) {
                const cs = sku ? String(sku).trim() : null;
                if (cs && cs !== before.sku) {
                    const [d] = await db.query('SELECT id FROM stationary WHERE sku = ? AND id != ? LIMIT 1', [cs, id]);
                    if (d.length) return res.status(409).json({ success: false, message: 'SKU already exists' });
                }
                if (cs !== before.sku) changes.sku = { from: before.sku, to: cs };
                fields.push('sku = ?'); params.push(cs);
            }

            if (unit !== undefined) {
                const cleanUnit = String(unit).trim();
                if (cleanUnit.length > 50) return res.status(400).json({ success: false, message: 'Unit must be 50 characters or fewer' });
                const nextUnit = cleanUnit || null;
                if (nextUnit !== (before.unit || null)) changes.unit = { from: before.unit || null, to: nextUnit };
                fields.push('unit = ?'); params.push(nextUnit);
            }

            if (description !== undefined) {
                const ds = description || null;
                if (ds !== before.description) changes.description = { from: before.description, to: ds };
                fields.push('description = ?'); params.push(ds);
            }

            if (price_per_unit !== undefined) {
                const n = Number(price_per_unit);
                if (isNaN(n) || n < 0) return res.status(400).json({ success: false, message: 'Price per unit must be >= 0' });
                newPpu = n;
                if (n !== Number(before.price_per_unit)) changes.price_per_unit = { from: Number(before.price_per_unit), to: n };
                fields.push('price_per_unit = ?'); params.push(n);
            }

            if (quantity !== undefined) {
                const n = parseInt(quantity, 10);
                if (isNaN(n) || n < 0) return res.status(400).json({ success: false, message: 'Quantity must be >= 0' });
                newQty = n;
                if (n !== before.quantity) changes.quantity = { from: before.quantity, to: n };
                fields.push('quantity = ?'); params.push(n);
            }

            if (category_id !== undefined) {
                const cid = category_id ? parseInt(category_id, 10) : null;
                if (cid !== before.category_id) changes.category_id = { from: before.category_id, to: cid };
                fields.push('category_id = ?'); params.push(cid);
            }

            if (req.file) {
                const ip = `/uploads/${req.file.filename}`;
                if (ip !== before.image) changes.image = { from: before.image, to: ip };
                fields.push('image = ?'); params.push(ip);

                if (before.image && String(before.image).startsWith('/uploads/')) {
                    const oldAbs = path.join(__dirname, '..', before.image.replace(/^\//, ''));
                    fs.promises.unlink(oldAbs).catch(() => { });
                }
            }

            if (price_per_unit !== undefined || quantity !== undefined) {
                const newTotal = computeTotal(newQty, newPpu);
                if (newTotal !== Number(before.total_price)) {
                    changes.total_price = { from: Number(before.total_price), to: newTotal };
                }
                fields.push('total_price = ?'); params.push(newTotal);
            }

            if (!fields.length) {
                return res.json({ success: true, message: 'No changes to apply', data: before });
            }

            fields.push('updated_by = ?', 'updated_at = NOW()');
            params.push(req.auth.id, id);

            await db.query(`UPDATE stationary SET ${fields.join(', ')} WHERE id = ?`, params);
            await db.query(
                `INSERT INTO stationary_history (stationary_id, action, changed_by, changes, created_at)
                 VALUES (?, 'update', ?, ?, NOW())`,
                [id, req.auth.id, JSON.stringify(changes)]
            );

            const [rows] = await db.query(
                `SELECT s.*, c.name AS category_name,
                        creator.fullname AS created_by_name,
                        updater.fullname AS updated_by_name,
                        updater.profile_image AS updated_by_image
                 FROM stationary s
                 LEFT JOIN categories c ON c.id = s.category_id
                 LEFT JOIN accounts creator ON creator.id = s.created_by
                 LEFT JOIN accounts updater ON updater.id = s.updated_by
                 WHERE s.id = ?`,
                [id]
            );

            invalidateStationaryCache(id);
            if (rows[0]) cache.set(ITEM_KEY(id), rows[0]);

            res.json({ success: true, message: 'Stationary updated', data: rows[0] });
        } catch (err) {
            console.error('[stationary/update]', err);
            res.status(500).json({ success: false, message: 'Failed to update stationary' });
        }
    });

    // DELETE /api/stationary/:id
    router.delete('/:id', requireRole('admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        let conn;
        try {
            conn = await db.getConnection();
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const [existing] = await conn.query('SELECT * FROM stationary WHERE id = ? LIMIT 1', [id]);
            if (!existing.length) return res.status(404).json({ success: false, message: 'Not found' });
            const before = existing[0];

            await conn.beginTransaction();

            // 1) Record history BEFORE deleting (so FK on stationary_id is still valid)
            await conn.query(
                `INSERT INTO stationary_history (stationary_id, action, changed_by, changes, created_at)
                 VALUES (?, 'delete', ?, ?, NOW())`,
                [id, req.auth.id, JSON.stringify({
                    name: before.name, barcode: before.barcode, sku: before.sku,
                    description: before.description,
                    price_per_unit: Number(before.price_per_unit),
                    quantity: before.quantity, total_price: Number(before.total_price),
                    category_id: before.category_id, image: before.image,
                })]
            );
            await recordDeleteHistory(conn, req, {
                itemType: 'Stationary item',
                itemId: id,
                itemName: before.name,
                details: {
                    barcode: before.barcode,
                    sku: before.sku,
                    quantity: before.quantity,
                    price_per_unit: Number(before.price_per_unit),
                    category_id: before.category_id,
                },
            });

            // 2) Detach withdrawals referencing this stationary (safe even if FK is SET NULL)
            await conn.query('UPDATE withdrawal_items SET stationary_id = NULL WHERE stationary_id = ?', [id]);

            // 3) Delete the stationary row
            await conn.query('DELETE FROM stationary WHERE id = ?', [id]);

            await conn.commit();

            // 4) Remove image file (best effort)
            if (before.image && String(before.image).startsWith('/uploads/')) {
                const abs = path.join(__dirname, '..', before.image.replace(/^\//, ''));
                fs.promises.unlink(abs).catch(() => { });
            }

            invalidateStationaryCache(id);

            res.json({ success: true, message: 'Stationary deleted' });
        } catch (err) {
            try { await conn.rollback(); } catch { }
            console.error('[stationary/delete]', err);
            res.status(500).json({ success: false, message: 'Failed to delete stationary' });
        } finally {
            if (conn) conn.release();
        }
    });

    // ---- Low stock notification helper ----
    async function checkLowStock(db, item, userId) {
        try {
            const threshold = Number(item.low_stock_threshold ?? 5);
            const qty = Number(item.quantity ?? 0);
            if (qty > threshold) return;

            const isOut = qty === 0;
            const [dup] = await db.query(
                `SELECT id FROM notifications
             WHERE stationary_id = ? AND type IN ('low_stock','out_of_stock')
               AND is_read = 0 LIMIT 1`, [item.id]
            );
            if (dup.length) return;

            await db.query(
                `INSERT INTO notifications
                (type, title, message, stationary_id, stationary_name,
                 quantity, threshold, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
                [
                    isOut ? 'out_of_stock' : 'low_stock',
                    isOut ? 'Out of stock' : 'Low stock alert',
                    isOut
                        ? `${item.name} is OUT OF STOCK.`
                        : `${item.name} is low: ${qty} left (threshold ${threshold}).`,
                    item.id, item.name, qty, threshold, userId,
                ]
            );
        } catch (e) { console.error('[lowStock]', e.message); }
    }

    return router;
};

module.exports.cache = cache;