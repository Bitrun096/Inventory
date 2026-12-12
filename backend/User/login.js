const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET;
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const profileUpload = multer({
    storage: multer.diskStorage({
        destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
        filename: (_req, file, cb) => {
            const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
            cb(null, `profile_${Date.now()}_${Math.round(Math.random() * 1e6)}${ext}`);
        },
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        if (/image\/(jpe?g|png|gif|webp)/.test(file.mimetype)) cb(null, true);
        else cb(new Error('Only image files are allowed (jpg, png, gif, webp)'));
    },
});

const SOFT_LOGIN_ERRORS = true;

function dashboardForRole(role) {
    const r = String(role || '').toLowerCase().trim();
    if (r === 'admin') return '/admin/dashboard';
    if (r === 'manager' || r === 'account manager' || r === 'account_manager') {
        return '/manager/dashboard';
    }
    if (r === 'staff') return '/staff/dashboard';
    return null;
}

function fail(res, status, message) {
    if (SOFT_LOGIN_ERRORS) {
        return res.status(200).json({ success: false, message });
    }
    return res.status(status).json({ success: false, message });
}

// ---- Bearer token middleware ----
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

module.exports = (db) => {
    if (!db || typeof db.query !== 'function') {
        throw new Error('[auth] db is undefined.');
    }

    const router = express.Router();

    // POST /api/auth/login
    router.post('/login', async (req, res) => {
        try {
            const { identifier, password } = req.body || {};

            if (!identifier || !String(identifier).trim()) {
                return fail(res, 400, 'Please enter your username or email.');
            }
            if (!password) {
                return fail(res, 400, 'Please enter your password.');
            }

            const [rows] = await db.query(
                `SELECT a.id, a.username, a.email, a.fullname, a.password, a.role,
                        a.department_id, d.name AS department, a.position, a.profile_image, a.is_active
                 FROM accounts a
                 LEFT JOIN departments d ON d.id = a.department_id
                 WHERE a.username = ? OR a.email = ? LIMIT 1`,
                [identifier, identifier]
            );

            if (!rows.length) {
                return fail(res, 401, 'No account found');
            }

            const user = rows[0];

            if (!user.is_active) {
                return fail(
                    res,
                    403,
                    'Your account is inactive. Please contact an administrator.'
                );
            }

            const ok = await bcrypt.compare(String(password), user.password);
            if (!ok) {
                return fail(res, 401, 'Incorrect password. Please try again.');
            }

            const redirect = dashboardForRole(user.role);
            if (!redirect) {
                return fail(
                    res,
                    403,
                    `Your role "${user.role}" is not allowed to sign in. Contact an admin.`
                );
            }

            const token = jwt.sign(
                { id: user.id, username: user.username, role: user.role },
                JWT_SECRET,
                { expiresIn: '8h' }
            );

            delete user.password;
            res.json({
                success: true,
                message: 'Login successful',
                token,
                user: { ...user, normalizedRole: String(user.role).toLowerCase() },
                redirect,
            });
        } catch (err) {
            console.error('[auth/login]', err);
            res.status(200).json({
                success: false,
                message: 'Login failed due to a server error. Please try again.',
            });
        }
    });

    // POST /api/auth/qr-login
    router.post('/qr-login', async (req, res) => {
        try {
            const { token } = req.body || {};
            if (!token) {
                return fail(res, 400, 'QR code is missing. Please scan again.');
            }

            let decoded;
            try {
                decoded = jwt.verify(token, JWT_SECRET);
            } catch {
                return fail(
                    res,
                    401,
                    'This QR code is invalid or has expired. Please generate a new one.'
                );
            }

            if (decoded.type !== 'qr_login') {
                return fail(res, 401, 'This QR code is not a valid login code.');
            }

            const [rows] = await db.query(
                `SELECT a.id, a.username, a.email, a.fullname, a.role,
                        a.department_id, d.name AS department, a.position, a.profile_image, a.is_active
                 FROM accounts a
                 LEFT JOIN departments d ON d.id = a.department_id
                 WHERE a.qr_token = ? LIMIT 1`,
                [token]
            );

            if (!rows.length) {
                return fail(
                    res,
                    401,
                    'This QR code is not linked to any account. Please generate a new one.'
                );
            }

            if (!rows[0].is_active) {
                return fail(
                    res,
                    403,
                    'Your account is inactive. Please contact an administrator.'
                );
            }

            const user = rows[0];
            const redirect = dashboardForRole(user.role);
            if (!redirect) {
                return fail(
                    res,
                    403,
                    `Your role "${user.role}" is not allowed to sign in. Contact an admin.`
                );
            }

            const sessionToken = jwt.sign(
                { id: user.id, username: user.username, role: user.role },
                JWT_SECRET,
                { expiresIn: '8h' }
            );

            res.json({
                success: true,
                message: 'Login successful',
                token: sessionToken,
                user: { ...user, normalizedRole: String(user.role).toLowerCase() },
                redirect,
            });
        } catch (err) {
            console.error('[auth/qr-login]', err);
            res.status(200).json({
                success: false,
                message: 'QR login failed due to a server error. Please try again.',
            });
        }
    });

    // GET /api/auth/me
    router.get('/me', async (req, res) => {
        try {
            const auth = req.headers.authorization || '';
            const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
            if (!token) return res.status(401).json({ message: 'No token provided' });

            const decoded = jwt.verify(token, JWT_SECRET);
            const [rows] = await db.query(
                `SELECT a.id, a.username, a.email, a.fullname, a.role,
                        a.department_id, d.name AS department, a.position, a.profile_image,
                        a.is_active, a.date_of_birth, a.address, a.phone_number, a.created_at
                 FROM accounts a
                 LEFT JOIN departments d ON d.id = a.department_id
                 WHERE a.id = ?`,
                [decoded.id]
            );
            if (!rows.length) return res.status(404).json({ message: 'Account not found' });
            if (!rows[0].is_active) {
                return res.status(403).json({ message: 'Account is inactive' });
            }

            res.json({ user: rows[0], redirect: dashboardForRole(rows[0].role) });
        } catch {
            res.status(401).json({ message: 'Invalid or expired token' });
        }
    });

    // POST /api/auth/change-password  ← NEW
    router.post('/profile-image', requireAuth, profileUpload.single('profile_image'), async (req, res) => {
        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    message: 'Please select a profile image.',
                });
            }

            const [rows] = await db.query(
                'SELECT profile_image FROM accounts WHERE id = ?',
                [req.auth.id]
            );
            if (!rows.length) {
                fs.unlink(req.file.path, () => {});
                return res.status(404).json({ success: false, message: 'Account not found' });
            }

            const oldImage = rows[0].profile_image;
            const profileImage = `/uploads/${req.file.filename}`;
            await db.query(
                'UPDATE accounts SET profile_image = ?, updated_at = NOW() WHERE id = ?',
                [profileImage, req.auth.id]
            );

            if (oldImage && String(oldImage).startsWith('/uploads/')) {
                const oldFilename = String(oldImage).replace('/uploads/', '');
                fs.unlink(path.join(UPLOAD_DIR, oldFilename), () => {});
            }

            res.json({
                success: true,
                message: 'Profile image updated successfully',
                profile_image: profileImage,
            });
        } catch (err) {
            if (req.file?.path) fs.unlink(req.file.path, () => {});
            console.error('[auth/profile-image]', err);
            res.status(500).json({
                success: false,
                message: 'Failed to update profile image',
                error: err.message,
            });
        }
    });

    router.post('/change-password', requireAuth, async (req, res) => {
        try {
            const { current_password, new_password } = req.body || {};

            if (!current_password || !new_password) {
                return res.status(400).json({
                    success: false,
                    message: 'current_password and new_password are required',
                });
            }
            if (String(new_password).length < 6) {
                return res.status(400).json({
                    success: false,
                    message: 'New password must be at least 6 characters',
                });
            }

            const [rows] = await db.query(
                'SELECT id, password FROM accounts WHERE id = ?',
                [req.auth.id]
            );
            if (!rows.length) {
                return res.status(404).json({ success: false, message: 'Account not found' });
            }

            const ok = await bcrypt.compare(String(current_password), rows[0].password);
            if (!ok) {
                return res.status(400).json({
                    success: false,
                    message: 'Current password is incorrect',
                });
            }

            const hashed = await bcrypt.hash(String(new_password), 10);
            await db.query('UPDATE accounts SET password = ? WHERE id = ?', [hashed, req.auth.id]);

            res.json({ success: true, message: 'Password updated successfully' });
        } catch (err) {
            console.error('[auth/change-password]', err);
            res.status(500).json({
                success: false,
                message: 'Failed to change password',
                error: err.message,
            });
        }
    });

    return router;
};