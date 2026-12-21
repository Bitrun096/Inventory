const express = require('express');
const jwt = require('jsonwebtoken');
require('dotenv').config();
const { recordDeleteHistory } = require('../Components/delete_history');

const JWT_SECRET = process.env.JWT_SECRET;

// ---- Simple in-memory cache ----
class SimpleCache {
    constructor(defaultTtlMs = 60_000) {
        this.store = new Map();
        this.defaultTtlMs = defaultTtlMs;
    }
    get(key) {
        const e = this.store.get(key);
        if (!e) return null;
        if (Date.now() > e.expiresAt) { this.store.delete(key); return null; }
        return e.value;
    }
    set(key, value, ttlMs = this.defaultTtlMs) {
        this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
    }
    invalidatePrefix(prefix) {
        for (const k of this.store.keys()) if (k.startsWith(prefix)) this.store.delete(k);
    }
}
const cache = new SimpleCache(60_000);
const CACHE_PREFIX = 'categories:';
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
        if (!norm.includes(role)) {
            return res.status(403).json({ success: false, message: 'You do not have permission to perform this action' });
        }
        next();
    };
}

function safeJsonParse(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'object') return v;
    try { return JSON.parse(v); } catch { return v; }
}

module.exports = (db) => {
    if (!db || typeof db.query !== 'function') throw new Error('[add_category] db is undefined.');

    const router = express.Router();
    router.use(requireAuth);

    // GET /api/categories
    router.get('/', async (req, res) => {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 9));
            const offset = (page - 1) * limit;
            const search = String(req.query.search || '').trim();

            const cacheKey = LIST_KEY({ page, limit, search });
            const cached = cache.get(cacheKey);
            if (cached) return res.json({ success: true, ...cached, cached: true });

            const where = [], params = [];
            if (search) {
                where.push('(c.name LIKE ? OR c.description LIKE ?)');
                params.push(`%${search}%`, `%${search}%`);
            }
            const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

            const [countRows] = await db.query(
                `SELECT COUNT(*) AS total FROM categories c ${whereSql}`, params
            );
            const total = countRows[0]?.total || 0;

            const [rows] = await db.query(
                `SELECT c.id, c.name, c.description,
                        c.created_by, c.updated_by, c.created_at, c.updated_at,
                        creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.role AS created_by_role,
                        creator.profile_image AS created_by_image,
                        updater.fullname AS updated_by_name,
                        updater.username AS updated_by_username,
                        updater.role AS updated_by_role,
                        updater.profile_image AS updated_by_image
                 FROM categories c
                 LEFT JOIN accounts creator ON creator.id = c.created_by
                 LEFT JOIN accounts updater ON updater.id = c.updated_by
                 ${whereSql}
                 ORDER BY c.created_at DESC
                 LIMIT ? OFFSET ?`,
                [...params, limit, offset]
            );

            const payload = {
                data: rows,
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
            };
            cache.set(cacheKey, payload);
            res.json({ success: true, ...payload });
        } catch (err) {
            console.error('[categories/list]', err);
            res.status(500).json({ success: false, message: 'Failed to load categories' });
        }
    });

    // GET /api/categories/:id
    router.get('/:id', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid category id' });

            const cached = cache.get(ITEM_KEY(id));
            if (cached) return res.json({ success: true, data: cached, cached: true });

            const [rows] = await db.query(
                `SELECT c.*,
                        creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.role AS created_by_role,
                        creator.profile_image AS created_by_image,
                        updater.fullname AS updated_by_name,
                        updater.username AS updated_by_username,
                        updater.role AS updated_by_role,
                        updater.profile_image AS updated_by_image
                 FROM categories c
                 LEFT JOIN accounts creator ON creator.id = c.created_by
                 LEFT JOIN accounts updater ON updater.id = c.updated_by
                 WHERE c.id = ? LIMIT 1`,
                [id]
            );
            if (!rows.length) return res.status(404).json({ success: false, message: 'Category not found' });
            cache.set(ITEM_KEY(id), rows[0]);
            res.json({ success: true, data: rows[0] });
        } catch (err) {
            console.error('[categories/get]', err);
            res.status(500).json({ success: false, message: 'Failed to load category' });
        }
    });

    // GET /api/categories/:id/history
    router.get('/:id/history', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid category id' });

            const [rows] = await db.query(
                `SELECT h.id, h.category_id, h.action, h.changes, h.created_at,
                        h.changed_by,
                        a.fullname       AS changed_by_name,
                        a.username       AS changed_by_username,
                        a.role           AS changed_by_role,
                        a.profile_image  AS changed_by_image
                 FROM category_history h
                 LEFT JOIN accounts a ON a.id = h.changed_by
                 WHERE h.category_id = ?
                 ORDER BY h.created_at DESC`,
                [id]
            );
            res.json({
                success: true,
                data: rows.map(r => ({ ...r, changes: safeJsonParse(r.changes) })),
            });
        } catch (err) {
            console.error('[categories/history]', err);
            res.status(500).json({ success: false, message: 'Failed to load history' });
        }
    });

    // POST /api/categories
    router.post('/', requireRole('admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        try {
            const { name, description } = req.body || {};
            if (!name || !String(name).trim()) {
                return res.status(400).json({ success: false, message: 'Category name is required' });
            }
            const cleanName = String(name).trim();
            if (cleanName.length > 100) {
                return res.status(400).json({ success: false, message: 'Name must be 100 characters or less' });
            }

            const [dup] = await db.query('SELECT id FROM categories WHERE name = ? LIMIT 1', [cleanName]);
            if (dup.length) {
                return res.status(409).json({ success: false, message: 'A category with this name already exists' });
            }

            const [result] = await db.query(
                `INSERT INTO categories (name, description, created_by, updated_by)
                 VALUES (?, ?, ?, ?)`,
                [cleanName, description || null, req.auth.id, req.auth.id]
            );

            await db.query(
                `INSERT INTO category_history (category_id, action, changed_by, changes, created_at)
                 VALUES (?, 'create', ?, ?, NOW())`,
                [result.insertId, req.auth.id,
                    JSON.stringify({ name: cleanName, description: description || null })]
            );

            cache.invalidatePrefix(CACHE_PREFIX);

            const [rows] = await db.query(
                `SELECT c.*, creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.profile_image AS created_by_image
                 FROM categories c
                 LEFT JOIN accounts creator ON creator.id = c.created_by
                 WHERE c.id = ?`,
                [result.insertId]
            );

            res.status(201).json({ success: true, message: 'Category created successfully', data: rows[0] });
        } catch (err) {
            console.error('[categories/create]', err);
            res.status(500).json({ success: false, message: 'Failed to create category' });
        }
    });

    // PUT /api/categories/:id
    router.put('/:id', requireRole('admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid category id' });

            const { name, description } = req.body || {};
            if (name !== undefined && !String(name).trim()) {
                return res.status(400).json({ success: false, message: 'Category name cannot be empty' });
            }

            const [existing] = await db.query('SELECT * FROM categories WHERE id = ? LIMIT 1', [id]);
            if (!existing.length) return res.status(404).json({ success: false, message: 'Category not found' });
            const before = existing[0];

            const fields = [], params = [], changes = {};

            if (name !== undefined) {
                const cleanName = String(name).trim();
                if (cleanName.length > 100) {
                    return res.status(400).json({ success: false, message: 'Name must be 100 characters or less' });
                }
                if (cleanName !== before.name) {
                    const [dup] = await db.query(
                        'SELECT id FROM categories WHERE name = ? AND id != ? LIMIT 1',
                        [cleanName, id]
                    );
                    if (dup.length) {
                        return res.status(409).json({ success: false, message: 'A category with this name already exists' });
                    }
                    changes.name = { from: before.name, to: cleanName };
                }
                fields.push('name = ?');
                params.push(cleanName);
            }

            if (description !== undefined) {
                const desc = description || null;
                if (desc !== before.description) changes.description = { from: before.description, to: desc };
                fields.push('description = ?');
                params.push(desc);
            }

            if (!fields.length) {
                return res.json({ success: true, message: 'No changes to apply', data: before });
            }

            fields.push('updated_by = ?', 'updated_at = NOW()');
            params.push(req.auth.id, id);

            await db.query(`UPDATE categories SET ${fields.join(', ')} WHERE id = ?`, params);

            await db.query(
                `INSERT INTO category_history (category_id, action, changed_by, changes, created_at)
                 VALUES (?, 'update', ?, ?, NOW())`,
                [id, req.auth.id, JSON.stringify(changes)]
            );

            cache.invalidatePrefix(CACHE_PREFIX);

            const [rows] = await db.query(
                `SELECT c.*, creator.fullname AS created_by_name,
                        updater.fullname AS updated_by_name,
                        updater.profile_image AS updated_by_image
                 FROM categories c
                 LEFT JOIN accounts creator ON creator.id = c.created_by
                 LEFT JOIN accounts updater ON updater.id = c.updated_by
                 WHERE c.id = ?`,
                [id]
            );

            res.json({ success: true, message: 'Category updated successfully', data: rows[0] });
        } catch (err) {
            console.error('[categories/update]', err);
            res.status(500).json({ success: false, message: 'Failed to update category' });
        }
    });

    // DELETE /api/categories/:id
    router.delete('/:id', requireRole('admin', 'manager', 'staff', 'account manager', 'account_manager'), async (req, res) => {
        let conn;
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid category id' });

            conn = await db.getConnection();
            await conn.beginTransaction();
            const [existing] = await conn.query('SELECT * FROM categories WHERE id = ? FOR UPDATE', [id]);
            if (!existing.length) {
                await conn.rollback();
                return res.status(404).json({ success: false, message: 'Category not found' });
            }
            const before = existing[0];

            await recordDeleteHistory(conn, req, {
                itemType: 'Category',
                itemId: id,
                itemName: before.name,
                details: { name: before.name, description: before.description },
            });

            await conn.query(
                `INSERT INTO category_history (category_id, action, changed_by, changes, created_at)
                 VALUES (?, 'delete', ?, ?, NOW())`,
                [id, req.auth.id,
                    JSON.stringify({ name: before.name, description: before.description })]
            );
            await conn.query('DELETE FROM categories WHERE id = ?', [id]);
            await conn.commit();

            cache.invalidatePrefix(CACHE_PREFIX);
            res.json({ success: true, message: 'Category deleted successfully' });
        } catch (err) {
            if (conn) {
                try { await conn.rollback(); } catch { /* transaction may already be complete */ }
            }
            console.error('[categories/delete]', err);
            res.status(500).json({ success: false, message: 'Failed to delete category' });
        } finally {
            if (conn) conn.release();
        }
    });

    return router;
};