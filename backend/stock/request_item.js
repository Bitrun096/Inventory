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

function requireRole(...allowed) {
  const norm = allowed.map(r => String(r).toLowerCase());
  return (req, res, next) => {
    const role = String(req.auth?.role || '').toLowerCase();
    if (!norm.includes(role)) return res.status(403).json({ success: false, message: 'No permission' });
    next();
  };
}

const genCode = () =>
  `REQ-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`;

module.exports = (db) => {
  const router = express.Router();
  router.use(requireAuth);

  router.post('/', async (req, res) => {
    let conn;
    try {
      const { note = '', items } = req.body || {};
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ success: false, message: 'At least one item is required' });
      }

      // validate
      const clean = [];
      for (const it of items) {
        const qty = parseInt(it.quantity, 10);
        const ppu = Number(it.price_per_unit);
        if (isNaN(qty) || qty <= 0) {
          return res.status(400).json({ success: false, message: 'Quantity must be > 0' });
        }
        if (isNaN(ppu) || ppu < 0) {
          return res.status(400).json({ success: false, message: 'Price per unit must be >= 0' });
        }
        const name = String(it.item_name || '').trim();
        if (!name) return res.status(400).json({ success: false, message: 'Item name required' });

        clean.push({
          stationary_id: it.stationary_id ? parseInt(it.stationary_id, 10) : null,
          item_name: name,
          unit: it.unit ? String(it.unit).trim() : null,
          price_per_unit: ppu,
          quantity: qty,
          is_custom: it.stationary_id ? 0 : 1,
          total_price: Number((qty * ppu).toFixed(2)),
        });
      }

      conn = await db.getConnection();
      await conn.beginTransaction();

      const code = genCode();
      const [r] = await conn.query(
        `INSERT INTO item_requests (request_code, requested_by, status, note, total_items)
         VALUES (?, ?, 'pending', ?, ?)`,
        [code, req.auth.id, note || null, clean.length]
      );
      const requestId = r.insertId;

      for (const it of clean) {
        await conn.query(
          `INSERT INTO item_request_items
             (request_id, stationary_id, item_name, unit, price_per_unit, quantity, total_price, is_custom)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [requestId, it.stationary_id, it.item_name, it.unit, it.price_per_unit,
           it.quantity, it.total_price, it.is_custom]
        );
      }

      await conn.query(
        `INSERT INTO item_request_history (request_id, action, changed_by, changes)
         VALUES (?, 'create', ?, ?)`,
        [requestId, req.auth.id, JSON.stringify({ items: clean, note })]
      );

      await conn.query(
        `INSERT INTO item_request_notifications
           (request_id, recipient_id, type, title, message, created_by)
         SELECT ?, id, 'new_request', ?, ?, ?
         FROM accounts
         WHERE is_active = 1
           AND LOWER(REPLACE(role, '_', ' ')) IN ('admin', 'manager', 'account manager')
           AND (id <> ? OR LOWER(TRIM(REPLACE(role, '_', ' '))) = 'admin')`,
        [requestId, 'New item request', `${req.auth.username || 'User'} requested ${clean.length} item(s).`, req.auth.id, req.auth.id]
      );

      await conn.commit();

      res.status(201).json({
        success: true,
        message: 'Request submitted',
        data: { id: requestId, request_code: code, status: 'pending', items: clean },
      });
    } catch (err) {
      if (conn) try { await conn.rollback(); } catch {}
      console.error('[item-requests/create]', err);
      res.status(500).json({ success: false, message: 'Failed to submit request' });
    } finally {
      if (conn) conn.release();
    }
  });

  // GET /api/item-requests  (list — user sees own, admin sees all)
  router.get('/', async (req, res) => {
    try {
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 9));
      const offset = (page - 1) * limit;
      const search = String(req.query.search || '').trim();
      const status = String(req.query.status || '').trim();
      const mine = String(req.query.mine || '') === '1';

      const role = String(req.auth.role || '').toLowerCase();
      const canApprove = ['admin', 'manager', 'account manager', 'account_manager'].includes(role);

      const where = [];
      const params = [];

      if (!canApprove || mine) {
        where.push('r.requested_by = ?');
        params.push(req.auth.id);
      }
      if (status) {
        where.push('r.status = ?');
        params.push(status);
      }
      if (search) {
        where.push('(r.request_code LIKE ? OR r.note LIKE ?)');
        params.push(`%${search}%`, `%${search}%`);
      }

      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

      const [[{ total }]] = await db.query(
        `SELECT COUNT(*) AS total FROM item_requests r ${whereSql}`, params
      );

      const [rows] = await db.query(
        `SELECT r.*,
                EXISTS (
                  SELECT 1
                  FROM item_request_notifications n
                  WHERE n.request_id = r.id
                    AND n.recipient_id = ?
                    AND n.is_read = 0
                ) AS has_unread_notification,
                u.fullname AS requested_by_name,
                u.username AS requested_by_username,
                u.profile_image AS requested_by_image,
                u.role AS requested_by_role,
                d.name AS requested_by_department,
                a.fullname AS approved_by_name,
                a.username AS approved_by_username,
                a.profile_image AS approved_by_image
         FROM item_requests r
         LEFT JOIN accounts u ON u.id = r.requested_by
         LEFT JOIN departments d ON d.id = u.department_id
         LEFT JOIN accounts a ON a.id = r.approved_by
         ${whereSql}
         ORDER BY r.created_at DESC
         LIMIT ? OFFSET ?`,
        [req.auth.id, ...params, limit, offset]
      );

      // attach items
      const ids = rows.map(r => r.id);
      let itemsMap = {};
      if (ids.length) {
        const [items] = await db.query(
          `SELECT * FROM item_request_items WHERE request_id IN (?)`, [ids]
        );
        itemsMap = items.reduce((acc, it) => {
          (acc[it.request_id] = acc[it.request_id] || []).push(it);
          return acc;
        }, {});
      }

      const data = rows.map(r => ({ ...r, items: itemsMap[r.id] || [] }));

      res.json({
        success: true,
        data,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      });
    } catch (err) {
      console.error('[item-requests/list]', err);
      res.status(500).json({ success: false, message: 'Failed to load requests' });
    }
  });

  // GET /api/item-requests/:id
  router.get('/:id', async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

      const [rows] = await db.query(
        `SELECT r.*,
                u.fullname AS requested_by_name,
                u.username AS requested_by_username,
                u.profile_image AS requested_by_image,
                u.role AS requested_by_role,
                d.name AS requested_by_department,
                a.fullname AS approved_by_name,
                a.username AS approved_by_username,
                a.profile_image AS approved_by_image,
                rj.fullname AS rejected_by_name,
                rj.username AS rejected_by_username
         FROM item_requests r
         LEFT JOIN accounts u ON u.id = r.requested_by
         LEFT JOIN departments d ON d.id = u.department_id
         LEFT JOIN accounts a ON a.id = r.approved_by
         LEFT JOIN accounts rj ON rj.id = r.rejected_by
         WHERE r.id = ? LIMIT 1`, [id]
      );
      if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });

      const [items] = await db.query(
        `SELECT * FROM item_request_items WHERE request_id = ?`, [id]
      );

      res.json({ success: true, data: { ...rows[0], items } });
    } catch (err) {
      console.error('[item-requests/get]', err);
      res.status(500).json({ success: false, message: 'Failed to load' });
    }
  });

  // GET /api/item-requests/:id/history
  router.get('/:id/history', async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

      const [rows] = await db.query(
        `SELECT h.*, a.fullname AS changed_by_name, a.username AS changed_by_username,
                a.profile_image AS changed_by_image, a.role AS changed_by_role
         FROM item_request_history h
         LEFT JOIN accounts a ON a.id = h.changed_by
         WHERE h.request_id = ?
         ORDER BY h.created_at DESC`, [id]
      );
      res.json({
        success: true,
        data: rows.map(r => ({ ...r, changes: typeof r.changes === 'string' ? JSON.parse(r.changes) : r.changes })),
      });
    } catch (err) {
      console.error('[item-requests/history]', err);
      res.status(500).json({ success: false, message: 'Failed to load history' });
    }
  });

  return router;
};