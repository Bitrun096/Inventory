// notifications.js
const express = require('express');
const jwt = require('jsonwebtoken');
require('dotenv').config();
const JWT_SECRET = process.env.JWT_SECRET;

function requireAuth(req, res, next) {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    if (!token) return res.status(401).json({ success: false, message: 'Not authenticated' });
    try { req.auth = jwt.verify(token, JWT_SECRET); next(); }
    catch { return res.status(401).json({ success: false, message: 'Invalid or expired token' }); }
}

module.exports = (db) => {
    const router = express.Router();
    router.use(requireAuth);

    // GET /api/notifications/item-requests?limit=20
    router.get('/item-requests', async (req, res) => {
        try {
            const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
            const [rows] = await db.query(
                `SELECT n.id, n.request_id, n.type, n.title, n.message, n.is_read, n.created_at,
                        r.request_code, r.status AS request_status,
                        a.fullname AS actor_name
                 FROM item_request_notifications n
                 JOIN item_requests r ON r.id = n.request_id
                 LEFT JOIN accounts a ON a.id = n.created_by
                 WHERE n.recipient_id = ?
                 ORDER BY n.created_at DESC
                 LIMIT ?`,
                [req.auth.id, limit]
            );
            const [unreadRows] = await db.query(
                `SELECT type, COUNT(*) AS unread_count
                 FROM item_request_notifications
                 WHERE recipient_id = ? AND is_read = 0
                 GROUP BY type`,
                [req.auth.id]
            );
            const unread_by_type = { new_request: 0, approved: 0, rejected: 0 };
            for (const row of unreadRows) {
                unread_by_type[row.type] = Number(row.unread_count) || 0;
            }
            const unread_count = Object.values(unread_by_type).reduce((total, count) => total + count, 0);
            res.json({ success: true, data: rows, unread_count, unread_by_type });
        } catch (err) {
            console.error('[notifications/item-requests]', err);
            res.status(500).json({ success: false, message: 'Failed to load request notifications' });
        }
    });

    // PATCH /api/notifications/item-requests/request/:requestId/read
    router.patch('/item-requests/request/:requestId/read', async (req, res) => {
        try {
            const requestId = parseInt(req.params.requestId, 10);
            if (!requestId) return res.status(400).json({ success: false, message: 'Invalid request id' });
            await db.query(
                `UPDATE item_request_notifications
                 SET is_read = 1
                 WHERE request_id = ? AND recipient_id = ? AND is_read = 0`,
                [requestId, req.auth.id]
            );
            res.json({ success: true });
        } catch (err) {
            console.error('[notifications/item-requests/read-request]', err);
            res.status(500).json({ success: false, message: 'Failed to mark request notifications read' });
        }
    });

    // PATCH /api/notifications/item-requests/read-all
    router.patch('/item-requests/read-all', async (req, res) => {
        try {
            await db.query(
                `UPDATE item_request_notifications
                 SET is_read = 1
                 WHERE recipient_id = ? AND is_read = 0`,
                [req.auth.id]
            );
            res.json({ success: true });
        } catch (err) {
            console.error('[notifications/item-requests/read-all]', err);
            res.status(500).json({ success: false, message: 'Failed to mark request notifications read' });
        }
    });

    // PATCH /api/notifications/item-requests/:id/read
    router.patch('/item-requests/:id/read', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            if (!id) return res.status(400).json({ success: false, message: 'Invalid notification id' });
            await db.query(
                `UPDATE item_request_notifications
                 SET is_read = 1
                 WHERE id = ? AND recipient_id = ?`,
                [id, req.auth.id]
            );
            res.json({ success: true });
        } catch (err) {
            console.error('[notifications/item-requests/read]', err);
            res.status(500).json({ success: false, message: 'Failed to mark request notification read' });
        }
    });

    // GET /api/notifications?unread=1&limit=20
    router.get('/', async (req, res) => {
        try {
            const unread = String(req.query.unread || '') === '1';
            const limit  = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
            const where  = unread ? 'WHERE is_read = 0' : '';
            const [rows] = await db.query(
                `SELECT * FROM notifications ${where}
                 ORDER BY created_at DESC LIMIT ?`, [limit]
            );
            const [[{ unread_count }]] = await db.query(
                'SELECT COUNT(*) AS unread_count FROM notifications WHERE is_read = 0'
            );
            res.json({ success: true, data: rows, unread_count });
        } catch (err) {
            console.error('[notifications/list]', err);
            res.status(500).json({ success: false, message: 'Failed to load notifications' });
        }
    });

    // PATCH /api/notifications/:id/read
    router.patch('/:id/read', async (req, res) => {
        try {
            const id = parseInt(req.params.id, 10);
            await db.query('UPDATE notifications SET is_read = 1 WHERE id = ?', [id]);
            res.json({ success: true });
        } catch (err) {
            res.status(500).json({ success: false, message: 'Failed to mark read' });
        }
    });

    // PATCH /api/notifications/read-all
    router.patch('/read-all', async (_req, res) => {
        try {
            await db.query('UPDATE notifications SET is_read = 1 WHERE is_read = 0');
            res.json({ success: true });
        } catch (err) {
            res.status(500).json({ success: false, message: 'Failed to mark all read' });
        }
    });

    return router;
};