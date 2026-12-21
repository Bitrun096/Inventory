const express = require('express');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET;
const HISTORY_ACCESS_ROLES = ['admin', 'manager', 'account manager', 'account_manager'];

function requireAuth(req, res, next) {
    const authorization = req.headers.authorization || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : null;
    if (!token) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    try {
        const auth = jwt.verify(token, JWT_SECRET);
        if (!Number.isInteger(Number(auth.id)) || Number(auth.id) <= 0) {
            return res.status(401).json({ success: false, message: 'Invalid or expired token' });
        }
        req.auth = auth;
        next();
    } catch {
        return res.status(401).json({ success: false, message: 'Invalid or expired token' });
    }
}

function requireHistoryAccess(db) {
    return async (req, res, next) => {
        const role = String(req.auth?.role || '').toLowerCase().trim();
        if (HISTORY_ACCESS_ROLES.includes(role)) return next();

        try {
            const [rows] = await db.query(
                `SELECT 1
                 FROM account_menu_permissions
                 WHERE account_id = ? AND menu_key = 'delete_history'
                 LIMIT 1`,
                [req.auth.id],
            );
            if (rows.length) return next();
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to view deletion history',
            });
        } catch (err) {
            console.error('[delete-history/permission]', err);
            return res.status(500).json({ success: false, message: 'Failed to check deletion history permission' });
        }
    }
}

async function recordDeleteHistory(db, req, { itemType, itemId, itemName, details = {} }) {
    const actorId = Number(req.auth?.id);
    if (!Number.isInteger(actorId) || actorId <= 0) {
        throw new Error('Authenticated user is required to record deletion history.');
    }

    const [users] = await db.query(
        'SELECT username, fullname FROM accounts WHERE id = ? LIMIT 1',
        [actorId],
    );
    const actor = users[0] || {};
    const storedActorId = users.length ? actorId : null;
    const actorUsername = String(actor.username || req.auth.username || 'unknown').slice(0, 100);
    const actorName = String(actor.fullname || actorUsername).slice(0, 150);
    const serializedDetails = JSON.stringify(details && typeof details === 'object' ? details : {});

    await db.query(
        `INSERT INTO delete_history
            (actor_id, actor_username, actor_name, item_type, item_id, item_name, details, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
            storedActorId,
            actorUsername,
            actorName,
            String(itemType || 'Item').slice(0, 80),
            String(itemId),
            String(itemName || `Item #${itemId}`).slice(0, 255),
            serializedDetails,
        ],
    );
}

function createDeleteHistoryRouter(db) {
    const router = express.Router();

    router.get('/', requireAuth, requireHistoryAccess(db), async (req, res) => {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
            const offset = (page - 1) * limit;
            const search = String(req.query.search || '').trim().slice(0, 200);
            const where = [];
            const params = [];

            if (search) {
                const like = `%${search}%`;
                where.push(`(
                    actor_name LIKE ? OR actor_username LIKE ? OR item_type LIKE ?
                    OR item_name LIKE ? OR item_id LIKE ? OR CAST(details AS CHAR) LIKE ?
                )`);
                params.push(like, like, like, like, like, like);
            }

            const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
            const [[count]] = await db.query(
                `SELECT COUNT(*) AS total FROM delete_history ${whereSql}`,
                params,
            );
            const [rows] = await db.query(
                `SELECT h.id, h.actor_id, h.actor_username, h.actor_name,
                        a.profile_image AS actor_image,
                        h.item_type, h.item_id, h.item_name, h.details, h.deleted_at
                 FROM delete_history h
                 LEFT JOIN accounts a ON a.id = h.actor_id
                 ${whereSql}
                 ORDER BY h.deleted_at DESC, h.id DESC
                 LIMIT ? OFFSET ?`,
                [...params, limit, offset],
            );

            res.json({
                success: true,
                data: rows,
                pagination: { page, limit, total: Number(count.total) },
            });
        } catch (err) {
            console.error('[delete-history/list]', err);
            res.status(500).json({ success: false, message: 'Failed to load deletion history' });
        }
    });

    return router;
}

module.exports = {
    createDeleteHistoryRouter,
    recordDeleteHistory,
    requireAuth,
};