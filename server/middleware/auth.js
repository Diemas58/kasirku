import pool from '../config/db.js';

export async function loadUser(req, _res, next) {
  const userId = req.session?.userId;
  if (!userId) {
    return next();
  }

  try {
    const [rows] = await pool.query(
      `SELECT id, name, username, role
       FROM users
       WHERE id = ? AND is_active = TRUE
       LIMIT 1`,
      [userId]
    );

    if (rows.length === 0) {
      return req.session.destroy((error) => {
        if (error) return next(error);
        return next();
      });
    }

    req.user = rows[0];
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Sesi tidak ditemukan atau sudah berakhir. Silakan masuk kembali.',
    });
  }
  return next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message:
          'Sesi tidak ditemukan atau sudah berakhir. Silakan masuk kembali.',
      });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Anda tidak memiliki akses ke fitur ini.',
      });
    }
    return next();
  };
}

export function requirePageAuth(req, res, next) {
  if (!req.user) {
    return res.redirect(302, '/?perlu=masuk');
  }
  return next();
}
