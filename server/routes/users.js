import { Router } from 'express';
import pool from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));

router.get('/', async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT id, name, username, role, is_active, created_at
     FROM users
     ORDER BY id`
  );

  res.json({
    success: true,
    data: rows.map((user) => ({
      ...user,
      is_active: Boolean(user.is_active),
    })),
  });
});

export default router;
