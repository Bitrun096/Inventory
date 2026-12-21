const express = require('express');
const jwt = require('jsonwebtoken');
const classroomItemCache = require('./add_classroom_item').cache;
require('dotenv').config();
const { recordDeleteHistory } = require('../Components/delete_history');

const JWT_SECRET = process.env.JWT_SECRET;

// ---- Cache keys ----
const CACHE_PREFIX = 'classroom:';
const LIST_PREFIX = `${CACHE_PREFIX}list:`;
const ITEM_PREFIX = `${CACHE_PREFIX}item:`;
const LIST_KEY = (p) => `${LIST_PREFIX}${JSON.stringify(p)}`;
const ITEM_KEY = (id) => `${ITEM_PREFIX}${id}`;
let classroomRetentionMigration;

async function migrateClassroomRetention(conn) {
    const [historyNameColumn] = await conn.query(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'classroom_history'
           AND COLUMN_NAME = 'classroom_name'`
    );
    if (!historyNameColumn.length) {
        await conn.query(
            'ALTER TABLE classroom_history ADD COLUMN classroom_name VARCHAR(100) DEFAULT NULL AFTER classroom_id'
        );
    }
    await conn.query(
        `UPDATE classroom_history
         SET classroom_name = JSON_UNQUOTE(JSON_EXTRACT(changes, '$.class_name'))
         WHERE classroom_name IS NULL AND action = 'delete'
           AND JSON_EXTRACT(changes, '$.class_name') IS NOT NULL`
    );

    const tables = [
        { name: 'classroom_history', constraint: 'fk_classroom_history_classroom' },
        { name: 'classroom_items', constraint: 'fk_ci_classroom' },
    ];

    for (const table of tables) {
        const [columns] = await conn.query(
            `SELECT IS_NULLABLE FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'classroom_id'`,
            [table.name]
        );
        if (!columns.length) throw new Error(`Missing ${table.name}.classroom_id column`);

        const [constraints] = await conn.query(
            `SELECT k.CONSTRAINT_NAME, r.DELETE_RULE
             FROM information_schema.KEY_COLUMN_USAGE k
             JOIN information_schema.REFERENTIAL_CONSTRAINTS r
               ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
              AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
             WHERE k.CONSTRAINT_SCHEMA = DATABASE()
               AND k.TABLE_NAME = ?
               AND k.COLUMN_NAME = 'classroom_id'
               AND k.REFERENCED_TABLE_NAME = 'classrooms'`,
            [table.name]
        );
        if (columns[0].IS_NULLABLE === 'YES'
            && constraints.length === 1
            && constraints[0].DELETE_RULE === 'SET NULL') continue;

        for (const constraint of constraints) {
            const safeName = String(constraint.CONSTRAINT_NAME).replace(/`/g, '``');
            await conn.query(`ALTER TABLE \`${table.name}\` DROP FOREIGN KEY \`${safeName}\``);
        }

        if (columns[0].IS_NULLABLE !== 'YES') {
            await conn.query(`ALTER TABLE \`${table.name}\` MODIFY classroom_id INT NULL`);
        }
        await conn.query(
            `ALTER TABLE \`${table.name}\`
             ADD CONSTRAINT \`${table.constraint}\`
             FOREIGN KEY (classroom_id) REFERENCES classrooms(id) ON DELETE SET NULL`
        );
    }
}

function ensureClassroomRetention(conn) {
    if (!classroomRetentionMigration) {
        classroomRetentionMigration = migrateClassroomRetention(conn).catch(error => {
            classroomRetentionMigration = null;
            throw error;
        });
    }
    return classroomRetentionMigration;
}

// ---- Simple cache ----
class SimpleCache {
    constructor(ttl = 60_000) { this.store = new Map(); this.ttl = ttl; }
    get(k) {
        const e = this.store.get(k);
        if (!e) return null;
        if (Date.now() > e.expiresAt) { this.store.delete(k); return null; }
        return e.value;
    }
    set(k, v, ttl = this.ttl) { this.store.set(k, { value: v, expiresAt: Date.now() + ttl }); }
    invalidate(k) { this.store.delete(k); }
    invalidatePrefix(p) { for (const k of this.store.keys()) if (k.startsWith(p)) this.store.delete(k); }
    invalidateLists() { this.invalidatePrefix(LIST_PREFIX); }
    invalidateAll() { this.store.clear(); }
}
const cache = new SimpleCache();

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
            console.error('[classroom/authorization]', err);
            res.status(500).json({ success: false, message: 'Failed to verify classroom permissions' });
        }
    };
}
function safeJsonParse(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'object') return v;
    try { return JSON.parse(v); } catch { return v; }
}

// ---- Validation helpers ----
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

function parseYear(v) {
    const n = parseInt(v, 10);
    if (isNaN(n)) return null;
    if (n < MIN_YEAR || n > MAX_YEAR) return null;
    return n;
}

module.exports = (db) => {
    if (!db || typeof db.query !== 'function') throw new Error('[add_classroom] db is undefined.');
    const router = express.Router();
    router.use(requireAuth);

    // GET /api/classrooms
    router.get('/', async (req, res) => {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 9));
            const offset = (page - 1) * limit;
            const search = String(req.query.search || '').trim();
            const year = req.query.year ? parseInt(req.query.year, 10) : null;

            const cacheKey = LIST_KEY({ page, limit, search, year });
            const cached = cache.get(cacheKey);
            if (cached) return res.json({ success: true, ...cached, cached: true });

            const where = [], params = [];
            if (search) {
                where.push('c.class_name LIKE ?');
                params.push(`%${search}%`);
            }
            if (year) { where.push('c.year = ?'); params.push(year); }
            const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

            const [[{ total }]] = await db.query(
                `SELECT COUNT(*) AS total FROM classrooms c ${whereSql}`, params
            );

            const [rows] = await db.query(
                `SELECT c.id, c.class_name, c.year,
                        c.created_by, c.updated_by, c.created_at, c.updated_at,
                        creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.profile_image AS created_by_image,
                        updater.fullname AS updated_by_name,
                        updater.username AS updated_by_username,
                        updater.profile_image AS updated_by_image
                 FROM classrooms c
                 LEFT JOIN accounts creator ON creator.id = c.created_by
                 LEFT JOIN accounts updater ON updater.id = c.updated_by
                 ${whereSql}
                 ORDER BY c.year DESC, c.class_name ASC
                 LIMIT ? OFFSET ?`,
                [...params, limit, offset]
            );

            const payload = { data: rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
            cache.set(cacheKey, payload);
            res.json({ success: true, ...payload });
        } catch (err) {
            console.error('[classroom/list]', err);
            res.status(500).json({ success: false, message: 'Failed to load classrooms' });
        }
    });

    // GET /api/classrooms/years  (distinct years for filter)
    router.get('/years', async (_req, res) => {
        try {
            const [rows] = await db.query(
                `SELECT DISTINCT year FROM classrooms ORDER BY year DESC`
            );
            res.json({ success: true, data: rows.map(r => r.year) });
        } catch (err) {
            console.error('[classroom/years]', err);
            res.status(500).json({ success: false, message: 'Failed to load years' });
        }
    });

    // GET /api/classrooms/:id
    router.get('/:id', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const cached = cache.get(ITEM_KEY(id));
            if (cached) return res.json({ success: true, data: cached, cached: true });

            const [rows] = await db.query(
                `SELECT c.*,
                        creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.profile_image AS created_by_image,
                        updater.fullname AS updated_by_name,
                        updater.username AS updated_by_username,
                        updater.profile_image AS updated_by_image
                 FROM classrooms c
                 LEFT JOIN accounts creator ON creator.id = c.created_by
                 LEFT JOIN accounts updater ON updater.id = c.updated_by
                 WHERE c.id = ? LIMIT 1`,
                [id]
            );
            if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });
            cache.set(ITEM_KEY(id), rows[0]);
            res.json({ success: true, data: rows[0] });
        } catch (err) {
            console.error('[classroom/get]', err);
            res.status(500).json({ success: false, message: 'Failed to load classroom' });
        }
    });

    // GET /api/classrooms/:id/history
    router.get('/:id/history', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const [rows] = await db.query(
                `SELECT h.id, h.classroom_id, h.classroom_name, h.action, h.changes, h.created_at,
                        h.changed_by,
                        a.fullname       AS changed_by_name,
                        a.username       AS changed_by_username,
                        a.role           AS changed_by_role,
                        a.profile_image  AS changed_by_image
                 FROM classroom_history h
                 LEFT JOIN accounts a ON a.id = h.changed_by
                 WHERE h.classroom_id = ?
                    OR CAST(JSON_UNQUOTE(JSON_EXTRACT(h.changes, '$.classroom_id')) AS UNSIGNED) = ?
                 ORDER BY h.created_at DESC`,
                [id, id]
            );
            res.json({ success: true, data: rows.map(r => ({ ...r, changes: safeJsonParse(r.changes) })) });
        } catch (err) {
            console.error('[classroom/history]', err);
            res.status(500).json({ success: false, message: 'Failed to load history' });
        }
    });

    // POST /api/classrooms
    router.post('/', requireRoleOrMenuPermission(db, 'classroom', 'admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        try {
            const { class_name, year } = req.body || {};

            if (!class_name || !String(class_name).trim()) {
                return res.status(400).json({ success: false, message: 'Class name is required' });
            }
            const cleanName = String(class_name).trim();
            if (cleanName.length > 100) {
                return res.status(400).json({ success: false, message: 'Class name too long (max 100)' });
            }

            const yearNum = parseYear(year);
            if (yearNum === null) {
                return res.status(400).json({ success: false, message: `Year must be between ${MIN_YEAR} and ${MAX_YEAR}` });
            }

            // Duplicate check: same year + class_name
            const [dup] = await db.query(
                'SELECT id FROM classrooms WHERE year = ? AND class_name = ? LIMIT 1',
                [yearNum, cleanName]
            );
            if (dup.length) {
                return res.status(409).json({ success: false, message: 'This class already exists for that year' });
            }

            const [result] = await db.query(
                `INSERT INTO classrooms (class_name, year, created_by, updated_by)
                 VALUES (?, ?, ?, ?)`,
                [cleanName, yearNum, req.auth.id, req.auth.id]
            );

            await db.query(
                `INSERT INTO classroom_history (classroom_id, action, changed_by, changes, created_at)
                 VALUES (?, 'create', ?, ?, NOW())`,
                [result.insertId, req.auth.id, JSON.stringify({
                    class_name: cleanName,
                    year: yearNum,
                })]
            );

            const [rows] = await db.query(
                `SELECT c.*,
                        creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.profile_image AS created_by_image
                 FROM classrooms c
                 LEFT JOIN accounts creator ON creator.id = c.created_by
                 WHERE c.id = ?`,
                [result.insertId]
            );

            cache.invalidateLists();
            if (rows[0]) cache.set(ITEM_KEY(result.insertId), rows[0]);

            res.status(201).json({ success: true, message: 'Classroom created', data: rows[0] });
        } catch (err) {
            console.error('[classroom/create]', err);
            res.status(500).json({ success: false, message: 'Failed to create classroom' });
        }
    });

    // PUT /api/classrooms/:id
    router.put('/:id', requireRoleOrMenuPermission(db, 'classroom', 'admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

            const [existing] = await db.query('SELECT * FROM classrooms WHERE id = ? LIMIT 1', [id]);
            if (!existing.length) return res.status(404).json({ success: false, message: 'Not found' });
            const before = existing[0];

            const { class_name, year } = req.body || {};
            const fields = [], params = [], changes = {};

            let newName = before.class_name;
            let newYear = before.year;

            if (class_name !== undefined) {
                const cn = String(class_name).trim();
                if (!cn) return res.status(400).json({ success: false, message: 'Class name cannot be empty' });
                if (cn.length > 100) return res.status(400).json({ success: false, message: 'Class name too long' });
                newName = cn;
                if (cn !== before.class_name) changes.class_name = { from: before.class_name, to: cn };
                fields.push('class_name = ?'); params.push(cn);
            }

            if (year !== undefined) {
                const yn = parseYear(year);
                if (yn === null) return res.status(400).json({ success: false, message: `Year must be between ${MIN_YEAR} and ${MAX_YEAR}` });
                newYear = yn;
                if (yn !== before.year) changes.year = { from: before.year, to: yn };
                fields.push('year = ?'); params.push(yn);
            }

            // Duplicate check if name or year changed
            if (class_name !== undefined || year !== undefined) {
                const [dup] = await db.query(
                    'SELECT id FROM classrooms WHERE year = ? AND class_name = ? AND id != ? LIMIT 1',
                    [newYear, newName, id]
                );
                if (dup.length) {
                    return res.status(409).json({ success: false, message: 'Another class with this name already exists for that year' });
                }
            }

            if (!fields.length) {
                return res.json({ success: true, message: 'No changes to apply', data: before });
            }

            fields.push('updated_by = ?', 'updated_at = NOW()');
            params.push(req.auth.id, id);

            await db.query(`UPDATE classrooms SET ${fields.join(', ')} WHERE id = ?`, params);
            await db.query(
                `INSERT INTO classroom_history (classroom_id, action, changed_by, changes, created_at)
                 VALUES (?, 'update', ?, ?, NOW())`,
                [id, req.auth.id, JSON.stringify(changes)]
            );

            const [rows] = await db.query(
                `SELECT c.*,
                        creator.fullname AS created_by_name,
                        creator.username AS created_by_username,
                        creator.profile_image AS created_by_image,
                        updater.fullname AS updated_by_name,
                        updater.username AS updated_by_username,
                        updater.profile_image AS updated_by_image
                 FROM classrooms c
                 LEFT JOIN accounts creator ON creator.id = c.created_by
                 LEFT JOIN accounts updater ON updater.id = c.updated_by
                 WHERE c.id = ?`,
                [id]
            );

            cache.invalidateLists();
            if (rows[0]) cache.set(ITEM_KEY(id), rows[0]);

            res.json({ success: true, message: 'Classroom updated', data: rows[0] });
        } catch (err) {
            console.error('[classroom/update]', err);
            res.status(500).json({ success: false, message: 'Failed to update classroom' });
        }
    });

    // DELETE /api/classrooms/:id
    router.delete('/:id', requireRoleOrMenuPermission(db, 'classroom', 'admin', 'manager', 'account manager', 'account_manager'), async (req, res) => {
        let conn;
        try {
            conn = await db.getConnection();
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });
            await ensureClassroomRetention(conn);

            const [existing] = await conn.query('SELECT * FROM classrooms WHERE id = ? LIMIT 1', [id]);
            if (!existing.length) return res.status(404).json({ success: false, message: 'Not found' });
            const before = existing[0];

            await conn.beginTransaction();

            // Preserve this audit record and existing classroom-item records when the room is deleted.
            await conn.query(
                `INSERT INTO classroom_history (classroom_id, classroom_name, action, changed_by, changes, created_at)
                 VALUES (?, ?, 'delete', ?, ?, NOW())`,
                [id, before.class_name, req.auth.id, JSON.stringify({
                    classroom_id: id,
                    class_name: before.class_name,
                    classroom_name: before.class_name,
                    year: before.year,
                })]
            );
            await recordDeleteHistory(conn, req, {
                itemType: 'Classroom',
                itemId: id,
                itemName: before.class_name,
                details: { class_name: before.class_name, year: before.year },
            });

            // 2) Delete the classroom row
            await conn.query('DELETE FROM classrooms WHERE id = ?', [id]);

            await conn.commit();

            cache.invalidateLists();
            cache.invalidate(ITEM_KEY(id));
            classroomItemCache.invalidatePrefix('classroom-items:');

            res.json({ success: true, message: 'Classroom deleted; classroom items and history were retained' });
        } catch (err) {
            try { await conn.rollback(); } catch { }
            console.error('[classroom/delete]', err);
            res.status(500).json({ success: false, message: 'Failed to delete classroom' });
        } finally {
            if (conn) conn.release();
        }
    });

    return router;
};

module.exports.cache = cache;