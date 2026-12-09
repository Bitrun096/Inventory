const express = require('express');
const jwt = require('jsonwebtoken');
require('dotenv').config();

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
const CACHE_PREFIX = 'departments:';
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

module.exports = (db) => {
    if (!db || typeof db.query !== 'function') throw new Error('[add_department] db is undefined.');

    const router = express.Router();
    router.use(requireAuth);

    // GET /api/departments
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
                where.push('d.name LIKE ?');
                params.push(`%${search}%`);
            }
            const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

            const [countRows] = await db.query(
                `SELECT COUNT(*) AS total FROM departments d ${whereSql}`, params
            );
            const total = countRows[0]?.total || 0;

            const [rows] = await db.query(
                `SELECT d.id, d.name,
                        d.created_by, d.updated_by, d.created_at, d.updated_at,
                        creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.role AS created_by_role,
                        creator.profile_image AS created_by_image,
                        updater.fullname AS updated_by_name,
                        updater.username AS updated_by_username,
                        updater.role AS updated_by_role,
                        updater.profile_image AS updated_by_image
                 FROM departments d
                 LEFT JOIN accounts creator ON creator.id = d.created_by
                 LEFT JOIN accounts updater ON updater.id = d.updated_by
                 ${whereSql}
                 ORDER BY d.created_at DESC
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
            console.error('[departments/list]', err);
            res.status(500).json({ success: false, message: 'Failed to load departments' });
        }
    });

    // GET /api/departments/:id
    router.get('/:id', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid department id' });

            const cached = cache.get(ITEM_KEY(id));
            if (cached) return res.json({ success: true, data: cached, cached: true });

            const [rows] = await db.query(
                `SELECT d.*,
                        creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.role AS created_by_role,
                        creator.profile_image AS created_by_image,
                        updater.fullname AS updated_by_name,
                        updater.username AS updated_by_username,
                        updater.role AS updated_by_role,
                        updater.profile_image AS updated_by_image
                 FROM departments d
                 LEFT JOIN accounts creator ON creator.id = d.created_by
                 LEFT JOIN accounts updater ON updater.id = d.updated_by
                 WHERE d.id = ? LIMIT 1`,
                [id]
            );
            if (!rows.length) return res.status(404).json({ success: false, message: 'Department not found' });
            cache.set(ITEM_KEY(id), rows[0]);
            res.json({ success: true, data: rows[0] });
        } catch (err) {
            console.error('[departments/get]', err);
            res.status(500).json({ success: false, message: 'Failed to load department' });
        }
    });

    // POST /api/departments
    router.post('/', requireRole('admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        try {
            const { name } = req.body || {};
            if (!name || !String(name).trim()) {
                return res.status(400).json({ success: false, message: 'Department name is required' });
            }
            const cleanName = String(name).trim();
            if (cleanName.length > 100) {
                return res.status(400).json({ success: false, message: 'Name must be 100 characters or less' });
            }

            const [dup] = await db.query('SELECT id FROM departments WHERE name = ? LIMIT 1', [cleanName]);
            if (dup.length) {
                return res.status(409).json({ success: false, message: 'A department with this name already exists' });
            }

            const [result] = await db.query(
                `INSERT INTO departments (name, created_by, updated_by)
                 VALUES (?, ?, ?)`,
                [cleanName, req.auth.id, req.auth.id]
            );

            cache.invalidatePrefix(CACHE_PREFIX);

            const [rows] = await db.query(
                `SELECT d.*, creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.profile_image AS created_by_image
                 FROM departments d
                 LEFT JOIN accounts creator ON creator.id = d.created_by
                 WHERE d.id = ?`,
                [result.insertId]
            );

            res.status(201).json({ success: true, message: 'Department created successfully', data: rows[0] });
        } catch (err) {
            console.error('[departments/create]', err);
            res.status(500).json({ success: false, message: 'Failed to create department' });
        }
    });

    // PUT /api/departments/:id
    router.put('/:id', requireRole('admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid department id' });

            const { name } = req.body || {};
            if (name !== undefined && !String(name).trim()) {
                return res.status(400).json({ success: false, message: 'Department name cannot be empty' });
            }

            const [existing] = await db.query('SELECT * FROM departments WHERE id = ? LIMIT 1', [id]);
            if (!existing.length) return res.status(404).json({ success: false, message: 'Department not found' });
            const before = existing[0];

            const fields = [], params = [];

            if (name !== undefined) {
                const cleanName = String(name).trim();
                if (cleanName.length > 100) {
                    return res.status(400).json({ success: false, message: 'Name must be 100 characters or less' });
                }
                if (cleanName !== before.name) {
                    const [dup] = await db.query(
                        'SELECT id FROM departments WHERE name = ? AND id != ? LIMIT 1',
                        [cleanName, id]
                    );
                    if (dup.length) {
                        return res.status(409).json({ success: false, message: 'A department with this name already exists' });
                    }
                }
                fields.push('name = ?');
                params.push(cleanName);
            }

            if (!fields.length) {
                return res.json({ success: true, message: 'No changes to apply', data: before });
            }

            fields.push('updated_by = ?', 'updated_at = NOW()');
            params.push(req.auth.id, id);

            await db.query(`UPDATE departments SET ${fields.join(', ')} WHERE id = ?`, params);

            cache.invalidatePrefix(CACHE_PREFIX);

            const [rows] = await db.query(
                `SELECT d.*, creator.fullname AS created_by_name,
                        updater.fullname AS updated_by_name,
                        updater.profile_image AS updated_by_image
                 FROM departments d
                 LEFT JOIN accounts creator ON creator.id = d.created_by
                 LEFT JOIN accounts updater ON updater.id = d.updated_by
                 WHERE d.id = ?`,
                [id]
            );

            res.json({ success: true, message: 'Department updated successfully', data: rows[0] });
        } catch (err) {
            console.error('[departments/update]', err);
            res.status(500).json({ success: false, message: 'Failed to update department' });
        }
    });

    // DELETE /api/departments/:id
    router.delete('/:id', requireRole('admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid department id' });

            const [existing] = await db.query('SELECT * FROM departments WHERE id = ? LIMIT 1', [id]);
            if (!existing.length) return res.status(404).json({ success: false, message: 'Department not found' });

            await db.query('DELETE FROM departments WHERE id = ?', [id]);

            cache.invalidatePrefix(CACHE_PREFIX);
            res.json({ success: true, message: 'Department deleted successfully' });
        } catch (err) {
            console.error('[departments/delete]', err);
            res.status(500).json({ success: false, message: 'Failed to delete department' });
        }
    });

    return router;
};