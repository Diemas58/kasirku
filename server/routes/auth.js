import { Router } from 'express';
import bcrypt from 'bcrypt';
import { rateLimit } from 'express-rate-limit';
import pool from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { SESSION_COOKIE_NAME, getCookieOptions } from '../config/session.js';

const LOGIN_WINDOW_MINUTES = 15;
const LOGIN_MAX_ATTEMPTS = 10;

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      return resolve();
    });
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) return reject(error);
      return resolve();
    });
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy((error) => {
      if (error) return reject(error);
      return resolve();
    });
  });
}

export function createAuthRouter() {
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const loginLimiter = rateLimit({
    windowMs: LOGIN_WINDOW_MINUTES * 60 * 1000,
    limit: LOGIN_MAX_ATTEMPTS,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).json({
        success: false,
        message:
          'Terlalu banyak percobaan login. Silakan coba lagi dalam 15 menit.',
      }),
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const username =
      typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username dan password wajib diisi.',
      });
    }

    if (username.length > 50 || password.length > 200) {
      return res.status(400).json({
        success: false,
        message: 'Username atau password tidak valid.',
      });
    }

    const [rows] = await pool.query(
      `SELECT id, name, username, password_hash, role, is_active
       FROM users
       WHERE username = ?
       LIMIT 1`,
      [username]
    );
    const user = rows[0];

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Username atau password salah.',
      });
    }

    const passwordCocok = await bcrypt.compare(password, user.password_hash);
    if (!passwordCocok) {
      return res.status(401).json({
        success: false,
        message: 'Username atau password salah.',
      });
    }

    if (!user.is_active) {
      return res.status(403).json({
        success: false,
        message: 'Akun Anda tidak aktif. Hubungi admin toko.',
      });
    }

    await regenerateSession(req);
    req.session.userId = user.id;
    await saveSession(req);

    return res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          name: user.name,
          username: user.username,
          role: user.role,
        },
      },
    });
  });

  router.post('/logout', async (req, res, next) => {
    try {
      if (req.session) {
        await destroySession(req);
      }
      res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions());
      return res.json({
        success: true,
        data: { message: 'Berhasil keluar.' },
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({
      success: true,
      data: { user: req.user },
    });
  });

  return router;
}
