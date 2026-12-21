const express = require('express');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET;
const MENU_KEYS = [
    'graph',
    'categories',
    'stationary',
    'withdraw',
    'restock_item',
    'accounts',
    'departments',
    'classroom',
    'classroom_item',
    'delete_history',
    'notification',
    'request',
    'approve',
];

function requireAuth(req, res, next) {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    if (!token) return res.status(401).json({ success: false, message: 'Not authenticated' });
    try {
        req.auth = jwt.verify(token, JWT_SECRET);
        next();
    } catch {
        return res.status(401).json({ success: false, message: 'Invalid or expired token' });
    }
}

function requireAdmin(req, res, next) {
    if (String(req.auth?.role || '').toLowerCase() !== 'admin') {
        return res.status(403).json({ success: false, message: 'Admin access required' });
    }
    next();
}

module.exports = (db) => {
    if (!db || typeof db.query !== 'function') {
        throw new Error('[menu_controller] db is undefined.');
    }

    const router = express.Router();
    router.use(requireAuth);

    const ensureTables = async () => {
        await db.query(`
            CREATE TABLE IF NOT EXISTS account_menu_permissions (
                account_id INT NOT NULL,
                menu_key VARCHAR(50) NOT NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (account_id, menu_key),
                FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS menu_controller_history (
                id INT AUTO_INCREMENT PRIMARY KEY,
                account_id INT NULL,
                changed_by INT NULL,
                menu_keys JSON NULL,
                action VARCHAR(20) NOT NULL DEFAULT 'update',
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL,
                FOREIGN KEY (changed_by) REFERENCES accounts(id) ON DELETE SET NULL
            )
        `);
    };

    router.get('/me', async (req, res) => {
        try {
            await ensureTables();
            const [accountRows] = await db.query(
                'SELECT role FROM accounts WHERE id = ?',
                [req.auth.id]
            );
            if (!accountRows.length) {
                return res.status(404).json({ success: false, message: 'Account not found' });
            }
            if (String(accountRows[0].role || '').toLowerCase() === 'admin') {
                return res.json({ success: true, is_admin: true, menu_keys: MENU_KEYS });
            }

            const [rows] = await db.query(
                'SELECT menu_key FROM account_menu_permissions WHERE account_id = ?',
                [req.auth.id]
            );
            res.json({
                success: true,
                is_admin: false,
                menu_keys: rows.map((row) => row.menu_key),
            });
        } catch (err) {
            console.error('[menu-permissions/me]', err);
            res.status(500).json({ success: false, message: 'Failed to load menu permissions' });
        }
    });

    router.get('/accounts', requireAdmin, async (req, res) => {
        try {
            await ensureTables();
            const search = String(req.query.search || '').trim();
            const params = [];
            let where = '';
            if (search) {
                where = 'WHERE a.username LIKE ? OR a.fullname LIKE ? OR a.email LIKE ?';
                const like = `%${search}%`;
                params.push(like, like, like);
            }
            const [rows] = await db.query(
                `SELECT a.id, a.username, a.fullname, a.email, a.role, a.profile_image, a.is_active
                 FROM accounts a
                 ${where}
                 ORDER BY a.fullname ASC, a.username ASC`,
                params
            );
            res.json({ success: true, data: rows });
        } catch (err) {
            console.error('[menu-permissions/accounts]', err);
            res.status(500).json({ success: false, message: 'Failed to load accounts' });
        }
    });

    router.get('/account/:accountId', requireAdmin, async (req, res) => {
        try {
            await ensureTables();
            const accountId = Number(req.params.accountId);
            if (!Number.isSafeInteger(accountId)) {
                return res.status(400).json({ success: false, message: 'Invalid account id' });
            }
            const [accountRows] = await db.query(
                'SELECT id, username, fullname, role, profile_image FROM accounts WHERE id = ?',
                [accountId]
            );
            if (!accountRows.length) {
                return res.status(404).json({ success: false, message: 'Account not found' });
            }
            const [permissionRows] = await db.query(
                'SELECT menu_key FROM account_menu_permissions WHERE account_id = ?',
                [accountId]
            );
            res.json({
                success: true,
                account: accountRows[0],
                menu_keys: String(accountRows[0].role).toLowerCase() === 'admin'
                    ? MENU_KEYS
                    : permissionRows.map((row) => row.menu_key),
            });
        } catch (err) {
            console.error('[menu-permissions/account]', err);
            res.status(500).json({ success: false, message: 'Failed to load account permissions' });
        }
    });

    router.put('/account/:accountId', requireAdmin, async (req, res) => {
        try {
            await ensureTables();
            const accountId = Number(req.params.accountId);
            if (!Number.isSafeInteger(accountId)) {
                return res.status(400).json({ success: false, message: 'Invalid account id' });
            }
            const [accountRows] = await db.query(
                'SELECT id, role FROM accounts WHERE id = ?',
                [accountId]
            );
            if (!accountRows.length) {
                return res.status(404).json({ success: false, message: 'Account not found' });
            }
            if (String(accountRows[0].role).toLowerCase() === 'admin') {
                return res.status(400).json({ success: false, message: 'Admin accounts always have all menus' });
            }

            const requestedKeys = Array.isArray(req.body?.menu_keys) ? req.body.menu_keys : [];
            const menuKeys = [...new Set(requestedKeys
                .map((key) => String(key))
                .filter((key) => MENU_KEYS.includes(key)))];

            const connection = await db.getConnection();
            try {
                await connection.beginTransaction();
                await connection.query('DELETE FROM account_menu_permissions WHERE account_id = ?', [accountId]);
                if (menuKeys.length) {
                    await connection.query(
                        'INSERT INTO account_menu_permissions (account_id, menu_key) VALUES ?',
                        [menuKeys.map((key) => [accountId, key])]
                    );
                }
                await connection.query(
                    `INSERT INTO menu_controller_history
                     (account_id, changed_by, menu_keys, action)
                     VALUES (?, ?, ?, 'update')`,
                    [accountId, req.auth.id, JSON.stringify(menuKeys)]
                );
                await connection.commit();
            } catch (err) {
                await connection.rollback();
                throw err;
            } finally {
                connection.release();
            }

            res.json({ success: true, menu_keys: menuKeys, message: 'Menu permissions updated' });
        } catch (err) {
            console.error('[menu-permissions/update]', err);
            res.status(500).json({ success: false, message: 'Failed to update menu permissions' });
        }
    });

    router.get('/history', requireAdmin, async (req, res) => {
        try {
            await ensureTables();
            const [rows] = await db.query(
                `SELECT h.id, h.account_id, h.changed_by, h.menu_keys, h.action, h.created_at,
                        a.username AS account_username, a.fullname AS account_fullname,
                        c.username AS changed_by_username, c.fullname AS changed_by_fullname
                 FROM menu_controller_history h
                 LEFT JOIN accounts a ON a.id = h.account_id
                 LEFT JOIN accounts c ON c.id = h.changed_by
                 ORDER BY h.created_at DESC, h.id DESC
                 LIMIT 200`
            );
            res.json({ success: true, data: rows });
        } catch (err) {
            console.error('[menu-permissions/history]', err);
            res.status(500).json({ success: false, message: 'Failed to load menu history' });
        }
    });

    return router;
};