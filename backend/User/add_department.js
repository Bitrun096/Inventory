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
const CACHE_PREFIX = 'departments:';
const LIST_KEY = (p) => `${CACHE_PREFIX}list:${JSON.stringify(p)}`;
const ITEM_KEY = (id) => `${CACHE_PREFIX}item:${id}`;

function safeJsonParse(value) {
    if (!value) return {};
    if (typeof value === 'object') return value;
    try { return JSON.parse(value); } catch { return {}; }
}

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

    let historyTablePromise;
    const ensureHistoryTable = () => {
        if (!historyTablePromise) {
            historyTablePromise = db.query(`
                CREATE TABLE IF NOT EXISTS department_history (
                    id            INT AUTO_INCREMENT PRIMARY KEY,
                    department_id INT NOT NULL,
                    action        ENUM('create','update','delete') NOT NULL,
                    changed_by    INT NULL,
                    changes       JSON NULL,
                    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_department (department_id),
                    FOREIGN KEY (changed_by) REFERENCES accounts(id) ON DELETE SET NULL
                )
            `).catch((err) => {
                historyTablePromise = null;
                throw err;
            });
        }
        return historyTablePromise;
    };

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

    // GET /api/departments/:id/history
    router.get('/:id/history', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid department id' });
            await ensureHistoryTable();

            const [rows] = await db.query(
                `SELECT h.id, h.department_id, h.action, h.changes, h.created_at,
                        h.changed_by,
                        a.fullname AS changed_by_name,
                        a.username AS changed_by_username,
                        a.role AS changed_by_role,
                        a.profile_image AS changed_by_image
                 FROM department_history h
                 LEFT JOIN accounts a ON a.id = h.changed_by
                 WHERE h.department_id = ?
                 ORDER BY h.created_at DESC`,
                [id]
            );
            res.json({
                success: true,
                data: rows.map(r => ({ ...r, changes: safeJsonParse(r.changes) })),
            });
        } catch (err) {
            console.error('[departments/history]', err);
            res.status(500).json({ success: false, message: 'Failed to load history' });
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
            await ensureHistoryTable();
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

            await db.query(
                `INSERT INTO department_history (department_id, action, changed_by, changes, created_at)
                 VALUES (?, 'create', ?, ?, NOW())`,
                [result.insertId, req.auth.id, JSON.stringify({ name: cleanName })]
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
            await ensureHistoryTable();
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid department id' });

            const { name } = req.body || {};
            if (name !== undefined && !String(name).trim()) {
                return res.status(400).json({ success: false, message: 'Department name cannot be empty' });
            }

            const [existing] = await db.query('SELECT * FROM departments WHERE id = ? LIMIT 1', [id]);
            if (!existing.length) return res.status(404).json({ success: false, message: 'Department not found' });
            const before = existing[0];

            const fields = [], params = [], changes = {};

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
                    changes.name = { from: before.name, to: cleanName };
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

            await db.query(
                `INSERT INTO department_history (department_id, action, changed_by, changes, created_at)
                 VALUES (?, 'update', ?, ?, NOW())`,
                [id, req.auth.id, JSON.stringify(changes)]
            );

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
        let conn;
        try {
            await ensureHistoryTable();
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid department id' });

            conn = await db.getConnection();
            await conn.beginTransaction();
            const [existing] = await conn.query('SELECT * FROM departments WHERE id = ? FOR UPDATE', [id]);
            if (!existing.length) {
                await conn.rollback();
                return res.status(404).json({ success: false, message: 'Department not found' });
            }

            await recordDeleteHistory(conn, req, {
                itemType: 'Department',
                itemId: id,
                itemName: existing[0].name,
                details: { name: existing[0].name },
            });

            await conn.query(
                `INSERT INTO department_history (department_id, action, changed_by, changes, created_at)
                 VALUES (?, 'delete', ?, ?, NOW())`,
                [id, req.auth.id, JSON.stringify({ name: existing[0].name })]
            );
            await conn.query('DELETE FROM departments WHERE id = ?', [id]);
            await conn.commit();

            cache.invalidatePrefix(CACHE_PREFIX);
            res.json({ success: true, message: 'Department deleted successfully' });
        } catch (err) {
            if (conn) {
                try { await conn.rollback(); } catch { /* transaction may already be complete */ }
            }
            console.error('[departments/delete]', err);
            res.status(500).json({ success: false, message: 'Failed to delete department' });
        } finally {
            if (conn) conn.release();
        }
    });

    return router;
};