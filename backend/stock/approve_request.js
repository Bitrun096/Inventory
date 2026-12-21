const express = require('express');
const jwt = require('jsonwebtoken');
const { invalidateStationaryCache } = require('../Config/stationary_cache');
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

module.exports = (db) => {
  const router = express.Router();
  router.use(requireAuth);
  router.use(requireRole('admin', 'manager', 'account manager', 'account_manager'));

  router.post('/:id/approve', async (req, res) => {
    let conn;
    try {
      const id = parseInt(req.params.id, 10);
      if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });

      const { insertCustom = true, note = '' } = req.body || {};

      conn = await db.getConnection();
      await conn.beginTransaction();

      const [reqRows] = await conn.query(
        `SELECT * FROM item_requests WHERE id = ? FOR UPDATE`, [id]
      );
      if (!reqRows.length) {
        await conn.rollback();
        return res.status(404).json({ success: false, message: 'Request not found' });
      }
      const request = reqRows[0];
      if (request.status !== 'pending') {
        await conn.rollback();
        return res.status(400).json({ success: false, message: `Request already ${request.status}` });
      }

      const [items] = await conn.query(
        `SELECT * FROM item_request_items WHERE request_id = ?`, [id]
      );
      if (!items.length) {
        await conn.rollback();
        return res.status(400).json({ success: false, message: 'No items in request' });
      }

      const historyChanges = { approved_items: [], note };

      for (const it of items) {
        let stationaryId = it.stationary_id;
        let stockBefore = null;
        let stockAfter = null;

        if (stationaryId) {
          // deduct from existing stationary
          const [stRows] = await conn.query(
            `SELECT id, name, quantity FROM stationary WHERE id = ? FOR UPDATE`,
            [stationaryId]
          );
          if (!stRows.length) {
            // item was deleted — skip or fail? We'll fail to be safe
            await conn.rollback();
            return res.status(400).json({
              success: false,
              message: `Stationary item "${it.item_name}" no longer exists (id ${stationaryId})`,
            });
          }
          const st = stRows[0];
          stockBefore = Number(st.quantity);
          if (stockBefore < it.quantity) {
            await conn.rollback();
            return res.status(400).json({
              success: false,
              message: `Not enough stock for "${st.name}". Available: ${stockBefore}, requested: ${it.quantity}`,
            });
          }
          stockAfter = stockBefore - it.quantity;

          await conn.query(
            `UPDATE stationary SET quantity = ?, total_price = ROUND(? * price_per_unit, 2),
                    updated_by = ?, updated_at = NOW()
             WHERE id = ?`,
            [stockAfter, stockAfter, req.auth.id, stationaryId]
          );
        } else if (insertCustom) {
          // Custom item — create a new stationary record with the requested qty then deduct
          // (so it becomes part of inventory history). We create with quantity = requested qty
          // and then deduct to 0? That would be weird. Better: create with quantity 0 and
          // record stock_before=0, stock_after=0, but that defeats "cut stock".
          // Decision: custom items are NOT added to stationary; they are recorded in history only.
          // If you want them added, uncomment below:
          /*
          const [ins] = await conn.query(
            `INSERT INTO stationary (name, unit, price_per_unit, quantity, total_price,
               created_by, updated_by, barcode, sku)
             VALUES (?, ?, ?, 0, 0, ?, ?, ?, ?)`,
            [it.item_name, it.unit, it.price_per_unit, req.auth.id, req.auth.id,
             `S${Date.now()}${Math.floor(Math.random()*900+100)}`,
             `UME-${Math.random().toString(36).slice(2,8).toUpperCase()}`]
          );
          stationaryId = ins.insertId;
          stockBefore = 0; stockAfter = 0;
          await conn.query(
            `UPDATE item_request_items SET stationary_id = ? WHERE id = ?`,
            [stationaryId, it.id]
          );
          */
        }

        await conn.query(
          `UPDATE item_request_items
           SET stock_before = ?, stock_after = ?
           WHERE id = ?`,
          [stockBefore, stockAfter, it.id]
        );

        historyChanges.approved_items.push({
          item_request_item_id: it.id,
          stationary_id: stationaryId,
          item_name: it.item_name,
          unit: it.unit,
          price_per_unit: Number(it.price_per_unit),
          quantity: it.quantity,
          total_price: Number(it.total_price),
          is_custom: !!it.is_custom,
          stock_before: stockBefore,
          stock_after: stockAfter,
        });
      }

      await conn.query(
        `UPDATE item_requests
         SET status = 'approved', approved_by = ?, approved_at = NOW(), updated_at = NOW()
         WHERE id = ?`,
        [req.auth.id, id]
      );

      await conn.query(
        `INSERT INTO item_request_history (request_id, action, changed_by, changes)
         VALUES (?, 'approve', ?, ?)`,
        [id, req.auth.id, JSON.stringify(historyChanges)]
      );

      await conn.query(
        `INSERT INTO item_request_notifications
           (request_id, recipient_id, type, title, message, created_by)
         VALUES (?, ?, 'approved', ?, ?, ?)`,
        [id, request.requested_by, 'Request approved', `Your request ${request.request_code} was approved.`, req.auth.id]
      );
      await conn.query(
        `UPDATE item_request_notifications
         SET is_read = 1
         WHERE request_id = ? AND recipient_id = ? AND type = 'new_request'`,
        [id, req.auth.id]
      );

      await conn.commit();
      invalidateStationaryCache();

      res.json({
        success: true,
        message: 'Request approved and stock updated',
        data: { id, status: 'approved', changes: historyChanges },
      });
    } catch (err) {
      if (conn) try { await conn.rollback(); } catch {}
      console.error('[item-requests/approve]', err);
      res.status(500).json({ success: false, message: 'Failed to approve request' });
    } finally {
      if (conn) conn.release();
    }
  });

  // -------------------------------------------------------
  // POST /api/item-requests/:id/reject
  // Body: { reason?: string }
  // -------------------------------------------------------
  router.post('/:id/reject', async (req, res) => {
    let conn;
    try {
      const id = parseInt(req.params.id, 10);
      if (!id) return res.status(400).json({ success: false, message: 'Invalid id' });
      const { reason = '' } = req.body || {};

      conn = await db.getConnection();
      await conn.beginTransaction();

      const [reqRows] = await conn.query(
        `SELECT * FROM item_requests WHERE id = ? FOR UPDATE`, [id]
      );
      if (!reqRows.length) {
        await conn.rollback();
        return res.status(404).json({ success: false, message: 'Request not found' });
      }
      const request = reqRows[0];
      if (request.status !== 'pending') {
        await conn.rollback();
        return res.status(400).json({ success: false, message: `Request already ${request.status}` });
      }

      await conn.query(
        `UPDATE item_requests
         SET status = 'rejected', rejected_by = ?, rejected_at = NOW(),
             reject_reason = ?, updated_at = NOW()
         WHERE id = ?`,
        [req.auth.id, reason || null, id]
      );

      await conn.query(
        `INSERT INTO item_request_history (request_id, action, changed_by, changes)
         VALUES (?, 'reject', ?, ?)`,
        [id, req.auth.id, JSON.stringify({ reason })]
      );

      await conn.query(
        `INSERT INTO item_request_notifications
           (request_id, recipient_id, type, title, message, created_by)
         VALUES (?, ?, 'rejected', ?, ?, ?)`,
        [id, request.requested_by, 'Request rejected', `Your request ${request.request_code} was rejected. ${reason || ''}`, req.auth.id]
      );
      await conn.query(
        `UPDATE item_request_notifications
         SET is_read = 1
         WHERE request_id = ? AND recipient_id = ? AND type = 'new_request'`,
        [id, req.auth.id]
      );

      await conn.commit();
      res.json({ success: true, message: 'Request rejected' });
    } catch (err) {
      if (conn) try { await conn.rollback(); } catch {}
      console.error('[item-requests/reject]', err);
      res.status(500).json({ success: false, message: 'Failed to reject request' });
    } finally {
      if (conn) conn.release();
    }
  });

  return router;
};