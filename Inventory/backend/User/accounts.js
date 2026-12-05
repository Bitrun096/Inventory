const express = require('express');
const NodeCache = require('node-cache');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET || 'change_this_secret_in_production';
if (!process.env.JWT_SECRET) {
}

const cache = new NodeCache({ stdTTL: 300 });
const ALLOWED_ROLES = ['admin', 'manager', 'staff'];

// ---- Upload dir ----
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---- Multer ----
const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
        cb(null, `profile_${Date.now()}_${Math.round(Math.random() * 1e6)}${ext}`);
    },
});
const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        if (/image\/(jpe?g|png|gif|webp)/.test(file.mimetype)) cb(null, true);
        else cb(new Error('Only image files are allowed (jpg, png, gif, webp)'));
    },
});

// ---- Helpers ----
const cacheKeyFor = ({ page, limit, search }) =>
    `accounts:list:${page}:${limit}:${(search || '').toLowerCase()}`;

const invalidateAllCache = () => {
    for (const key of cache.keys()) {
        if (key.startsWith('accounts:list')) cache.del(key);
    }
};

const buildQr = async (username, role) => {
    const qrToken = jwt.sign(
        { username, role, type: 'qr_login' },
        JWT_SECRET,
        { expiresIn: '365d' }
    );
    const qrCodeDataUrl = await QRCode.toDataURL(
        JSON.stringify({ token: qrToken, username }),
        { width: 320, margin: 1, color: { dark: '#1e293b', light: '#ffffff' } }
    );
    return { qrToken, qrCodeDataUrl };
};

const toActive = (v) => {
    if (v === undefined || v === null || v === '') return 1;
    if (typeof v === 'boolean') return v ? 1 : 0;
    return ['1', 'true', 'on', 'yes'].includes(String(v).toLowerCase()) ? 1 : 0;
};

const removeFile = (urlPath) => {
    if (!urlPath || !urlPath.startsWith('/uploads/')) return;
    const filename = urlPath.replace('/uploads/', '');
    fs.promises.unlink(path.join(UPLOAD_DIR, filename)).catch(() => { });
};

const cleanupUploaded = (file) => {
    if (file?.path) fs.promises.unlink(file.path).catch(() => { });
};

const opt = (v) => {
    if (v === undefined || v === null) return null;
    const s = String(v).trim();
    return s === '' ? null : s;
};

const validateLengths = (fields) => {
    const limits = {
        username: 100, email: 150, fullname: 150,
        phone_number: 20, department: 100, position: 100,
    };
    for (const [k, max] of Object.entries(limits)) {
        if (fields[k] && String(fields[k]).length > max) return `${k} exceeds ${max} characters`;
    }
    return null;
};

const wantsRegenerate = (v) =>
    ['1', 'true', 'on', 'yes'].includes(String(v || '').toLowerCase());

//=== FACTORY===
module.exports = (db) => {
    if (!db || typeof db.query !== 'function') {
        throw new Error('[admin_accounts] db is undefined. Config/config.js must export { db } or { pool }.');
    }

    const router = express.Router();

    // Helper: regenerate QR for a given row and persist it
    const regenerateQrForAccount = async (id, username, role) => {
        const { qrToken, qrCodeDataUrl } = await buildQr(username, role);
        await db.query(
            'UPDATE accounts SET qr_code = ?, qr_token = ?, qr_updated_at = NOW() WHERE id = ?',
            [qrCodeDataUrl, qrToken, id]
        );
        return { qr_token: qrToken, qr_code: qrCodeDataUrl };
    };

    // LIST (paginated + search)
    router.get('/', async (req, res) => {
        try {
            const page = Math.max(1, parseInt(req.query.page) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 10));
            const offset = (page - 1) * limit;
            const search = (req.query.search || '').trim();

            const key = cacheKeyFor({ page, limit, search });
            const cached = cache.get(key);
            if (cached) return res.json({ source: 'cache', ...cached });

            let where = '';
            const params = [];
            if (search) {
                where = `WHERE username LIKE ? OR fullname LIKE ? OR email LIKE ?
                    OR department LIKE ? OR position LIKE ? OR role LIKE ?`;
                const like = `%${search}%`;
                params.push(like, like, like, like, like, like);
            }

            const [countRows] = await db.query(
                `SELECT COUNT(*) AS total FROM accounts ${where}`,
                params
            );
            const total = countRows[0].total;

            const [rows] = await db.query(
                `SELECT id, username, email, fullname, date_of_birth, address,
                phone_number, role, department, position, profile_image,
                qr_code, qr_token, qr_updated_at, is_active, created_at, updated_at
         FROM accounts
         ${where}
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`,
                [...params, limit, offset]
            );

            const payload = {
                data: rows,
                pagination: {
                    page,
                    limit,
                    total,
                    totalPages: Math.max(1, Math.ceil(total / limit)),
                },
            };
            cache.set(key, payload);
            res.json({ source: 'db', ...payload });
        } catch (err) {
            console.error('[list]', err);
            res.status(500).json({ message: 'Failed to fetch accounts', error: err.message });
        }
    });

    // QR LOGIN (before /:id)
    router.post('/qr-login', async (req, res) => {
        try {
            const { token } = req.body || {};
            if (!token) return res.status(400).json({ message: 'QR token required' });

            let decoded;
            try {
                decoded = jwt.verify(token, JWT_SECRET);
            } catch {
                return res.status(401).json({ message: 'Invalid or expired QR code' });
            }
            if (decoded.type !== 'qr_login') {
                return res.status(401).json({ message: 'Invalid QR token type' });
            }

            const [rows] = await db.query(
                'SELECT id, username, email, fullname, role, is_active FROM accounts WHERE qr_token = ?',
                [token]
            );
            if (!rows.length) return res.status(401).json({ message: 'QR not recognized' });
            if (!rows[0].is_active) return res.status(403).json({ message: 'Account is inactive' });

            const sessionToken = jwt.sign(
                { id: rows[0].id, username: rows[0].username, role: rows[0].role },
                JWT_SECRET,
                { expiresIn: '8h' }
            );
            res.json({ message: 'Login successful', user: rows[0], token: sessionToken });
        } catch (err) {
            console.error('[qr-login]', err);
            res.status(500).json({ message: 'QR login failed', error: err.message });
        }
    });

    // GET ONE
    router.get('/:id', async (req, res) => {
        try {
            const [rows] = await db.query(
                `SELECT id, username, email, fullname, date_of_birth, address,
                phone_number, role, department, position, profile_image,
                qr_code, qr_token, qr_updated_at, is_active, created_at, updated_at
         FROM accounts WHERE id = ?`,
                [req.params.id]
            );
            if (!rows.length) return res.status(404).json({ message: 'Account not found' });
            res.json(rows[0]);
        } catch (err) {
            console.error('[getOne]', err);
            res.status(500).json({ message: 'Failed to fetch account', error: err.message });
        }
    });

    // GET QR
    router.get('/:id/qr', async (req, res) => {
        try {
            const [rows] = await db.query(
                'SELECT qr_code, qr_token, qr_updated_at, username FROM accounts WHERE id = ?',
                [req.params.id]
            );
            if (!rows.length) return res.status(404).json({ message: 'Account not found' });
            res.json({
                qr_code: rows[0].qr_code || null,
                qr_token: rows[0].qr_token || null,
                qr_updated_at: rows[0].qr_updated_at || null,
                username: rows[0].username,
            });
        } catch (err) {
            console.error('[getQr]', err);
            res.status(500).json({ message: 'Failed to fetch QR code', error: err.message });
        }
    });

    // REGENERATE QR (manual)
    router.post('/:id/regenerate-qr', async (req, res) => {
        try {
            const [rows] = await db.query(
                'SELECT id, username, role FROM accounts WHERE id = ?',
                [req.params.id]
            );
            if (!rows.length) return res.status(404).json({ message: 'Account not found' });

            const { qr_token, qr_code } = await regenerateQrForAccount(
                rows[0].id, rows[0].username, rows[0].role
            );

            invalidateAllCache();
            res.json({ message: 'QR regenerated', qr_token, qr_code });
        } catch (err) {
            console.error('[regenerateQr]', err);
            res.status(500).json({ message: 'Failed to regenerate QR', error: err.message });
        }
    });

    // CREATE
    router.post('/', upload.single('profile_image'), async (req, res) => {
        try {
            const {
                username, password, email, fullname,
                date_of_birth, address, phone_number,
                role, department, position, is_active,
            } = req.body || {};

            const uname = opt(username);
            const pwd = opt(password);
            const mail = opt(email);
            const name = opt(fullname);

            if (!uname || !pwd || !mail || !name) {
                cleanupUploaded(req.file);
                return res.status(400).json({ message: 'username, password, email and fullname are required' });
            }

            const lenErr = validateLengths({
                username: uname, email: mail, fullname: name,
                phone_number, department, position,
            });
            if (lenErr) {
                cleanupUploaded(req.file);
                return res.status(400).json({ message: lenErr });
            }

            const finalRole = ALLOWED_ROLES.includes(role) ? role : 'staff';

            const [exists] = await db.query(
                'SELECT id FROM accounts WHERE username = ? OR email = ?',
                [uname, mail]
            );
            if (exists.length) {
                cleanupUploaded(req.file);
                return res.status(409).json({ message: 'Username or email already exists' });
            }

            const hashedPassword = await bcrypt.hash(pwd, 10);
            const { qrToken, qrCodeDataUrl } = await buildQr(uname, finalRole);
            const profileImage = req.file ? `/uploads/${req.file.filename}` : null;
            const active = toActive(is_active);

            const [result] = await db.query(`
        INSERT INTO accounts
          (username, password, email, fullname, date_of_birth, address,
           phone_number, role, department, position, profile_image,
           qr_code, qr_token, qr_updated_at, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)
      `, [
                uname, hashedPassword, mail, name,
                opt(date_of_birth), opt(address), opt(phone_number),
                finalRole, opt(department), opt(position), profileImage,
                qrCodeDataUrl, qrToken, active,
            ]);

            invalidateAllCache();
            res.status(201).json({ message: 'Account created', id: result.insertId, qr_code: qrCodeDataUrl });
        } catch (err) {
            console.error('[create]', err);
            cleanupUploaded(req.file);
            res.status(500).json({ message: 'Failed to create account', error: err.message });
        }
    });

    // UPDATE
    router.put('/:id', upload.single('profile_image'), async (req, res) => {
        try {
            const { id } = req.params;
            const {
                username, password, email, fullname,
                date_of_birth, address, phone_number,
                role, department, position, is_active,
            } = req.body || {};

            const uname = opt(username);
            const mail = opt(email);
            const name = opt(fullname);

            if (!uname || !mail || !name) {
                cleanupUploaded(req.file);
                return res.status(400).json({ message: 'username, email and fullname are required' });
            }

            const lenErr = validateLengths({
                username: uname, email: mail, fullname: name,
                phone_number, department, position,
            });
            if (lenErr) {
                cleanupUploaded(req.file);
                return res.status(400).json({ message: lenErr });
            }

            const [existing] = await db.query('SELECT * FROM accounts WHERE id = ?', [id]);
            if (!existing.length) {
                cleanupUploaded(req.file);
                return res.status(404).json({ message: 'Account not found' });
            }
            const old = existing[0];

            const [dupes] = await db.query(
                'SELECT id FROM accounts WHERE (username = ? OR email = ?) AND id <> ?',
                [uname, mail, id]
            );
            if (dupes.length) {
                cleanupUploaded(req.file);
                return res.status(409).json({ message: 'Username or email already in use' });
            }

            const finalRole = ALLOWED_ROLES.includes(role) ? role : old.role;

            let hashedPassword = old.password;
            if (password && String(password).trim() !== '') {
                hashedPassword = await bcrypt.hash(String(password), 10);
            }

            let profileImage = old.profile_image;
            if (req.file) {
                removeFile(old.profile_image);
                profileImage = `/uploads/${req.file.filename}`;
            }

            const active = toActive(is_active);

            // ---- QR regeneration logic ----
            let qrCodeDataUrl = old.qr_code;
            let qrToken = old.qr_token;
            let qrUpdatedAt = old.qr_updated_at;

            const shouldRegenerate =
                wantsRegenerate(req.body.regenerate_qr) ||
                uname !== old.username ||
                finalRole !== old.role;

            if (shouldRegenerate) {
                const built = await buildQr(uname, finalRole);
                qrToken = built.qrToken;
                qrCodeDataUrl = built.qrCodeDataUrl;
                qrUpdatedAt = new Date();
            }

            await db.query(`
        UPDATE accounts SET
          username = ?, password = ?, email = ?, fullname = ?,
          date_of_birth = ?, address = ?, phone_number = ?,
          role = ?, department = ?, position = ?, profile_image = ?,
          qr_code = ?, qr_token = ?, qr_updated_at = ?, is_active = ?
        WHERE id = ?
      `, [
                uname, hashedPassword, mail, name,
                opt(date_of_birth), opt(address), opt(phone_number),
                finalRole, opt(department), opt(position), profileImage,
                qrCodeDataUrl, qrToken, qrUpdatedAt, active, id,
            ]);

            invalidateAllCache();
            res.json({
                message: 'Account updated',
                qr_regenerated: shouldRegenerate,
                qr_code: qrCodeDataUrl,
            });
        } catch (err) {
            console.error('[update]', err);
            cleanupUploaded(req.file);
            res.status(500).json({ message: 'Failed to update account', error: err.message });
        }
    });

    // DELETE
    router.delete('/:id', async (req, res) => {
        try {
            const [rows] = await db.query(
                'SELECT profile_image FROM accounts WHERE id = ?',
                [req.params.id]
            );
            if (!rows.length) return res.status(404).json({ message: 'Account not found' });

            const [result] = await db.query('DELETE FROM accounts WHERE id = ?', [req.params.id]);
            if (!result.affectedRows) return res.status(404).json({ message: 'Account not found' });

            removeFile(rows[0].profile_image);
            invalidateAllCache();
            res.json({ message: 'Account deleted' });
        } catch (err) {
            console.error('[delete]', err);
            res.status(500).json({ message: 'Failed to delete account', error: err.message });
        }
    });

    // TOGGLE ACTIVE
    router.patch('/:id/toggle', async (req, res) => {
        try {
            const [rows] = await db.query('SELECT is_active FROM accounts WHERE id = ?', [req.params.id]);
            if (!rows.length) return res.status(404).json({ message: 'Account not found' });

            const newState = rows[0].is_active ? 0 : 1;
            await db.query('UPDATE accounts SET is_active = ? WHERE id = ?', [newState, req.params.id]);
            invalidateAllCache();
            res.json({ message: 'Status updated', is_active: newState });
        } catch (err) {
            console.error('[toggle]', err);
            res.status(500).json({ message: 'Failed to toggle status', error: err.message });
        }
    });

    return router;
};