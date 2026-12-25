import { Router } from 'express';
import pool from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

const MAX_CATEGORY_NAME_LENGTH = 100;

function fail(res, status, message) {
  return res.status(status).json({ success: false, message });
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parsePositiveInt(value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function parseCategoryName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  if (!name || name.length > MAX_CATEGORY_NAME_LENGTH) return null;
  return name;
}

async function findCategoryByName(name, excludeId = null) {
  const params = [name];
  let sql = 'SELECT id, name FROM categories WHERE name = ?';
  if (excludeId !== null) {
    sql += ' AND id <> ?';
    params.push(excludeId);
  }
  sql += ' LIMIT 1';
  const [rows] = await pool.query(sql, params);
  return rows[0] ?? null;
}

async function getCategoryWithCount(id) {
  const [rows] = await pool.query(
    `SELECT c.id, c.name, COUNT(p.id) AS product_count
     FROM categories c
     LEFT JOIN products p ON p.category_id = c.id
     WHERE c.id = ?
     GROUP BY c.id, c.name
     LIMIT 1`,
    [id]
  );
  if (rows.length === 0) return null;
  return {
    id: Number(rows[0].id),
    name: rows[0].name,
    product_count: Number(rows[0].product_count),
  };
}

router.use(requireAuth, requireRole('admin'));

router.get('/', async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT c.id, c.name, COUNT(p.id) AS product_count
     FROM categories c
     LEFT JOIN products p ON p.category_id = c.id
     GROUP BY c.id, c.name
     ORDER BY c.name ASC, c.id ASC`
  );

  return res.json({
    success: true,
    data: rows.map((row) => ({
      id: Number(row.id),
      name: row.name,
      product_count: Number(row.product_count),
    })),
  });
});

router.post('/', async (req, res, next) => {
  const body = isPlainObject(req.body) ? req.body : {};
  const name = parseCategoryName(body.name);

  if (!name) {
    return fail(
      res,
      400,
      'Nama kategori wajib diisi (maksimal 100 karakter).'
    );
  }

  const duplicate = await findCategoryByName(name);
  if (duplicate) {
    return fail(res, 409, `Kategori "${name}" sudah ada.`);
  }

  try {
    const [result] = await pool.query(
      'INSERT INTO categories (name) VALUES (?)',
      [name]
    );
    return res.status(201).json({
      success: true,
      data: { id: result.insertId, name, product_count: 0 },
    });
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      return fail(res, 409, `Kategori "${name}" sudah ada.`);
    }
    return next(error);
  }
});

router.put('/:id', async (req, res, next) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    return fail(res, 400, 'ID kategori tidak valid.');
  }

  const body = isPlainObject(req.body) ? req.body : {};
  const name = parseCategoryName(body.name);

  if (!name) {
    return fail(
      res,
      400,
      'Nama kategori wajib diisi (maksimal 100 karakter).'
    );
  }

  const existing = await getCategoryWithCount(id);
  if (!existing) {
    return fail(res, 404, 'Kategori tidak ditemukan.');
  }

  const duplicate = await findCategoryByName(name, id);
  if (duplicate) {
    return fail(res, 409, `Kategori "${name}" sudah ada.`);
  }

  try {
    await pool.query('UPDATE categories SET name = ? WHERE id = ?', [name, id]);
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      return fail(res, 409, `Kategori "${name}" sudah ada.`);
    }
    return next(error);
  }

  return res.json({
    success: true,
    data: { id, name, product_count: existing.product_count },
  });
});

router.delete('/:id', async (req, res, next) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    return fail(res, 400, 'ID kategori tidak valid.');
  }

  const existing = await getCategoryWithCount(id);
  if (!existing) {
    return fail(res, 404, 'Kategori tidak ditemukan.');
  }

  if (existing.product_count > 0) {
    return fail(
      res,
      409,
      `Kategori tidak dapat dihapus karena masih digunakan oleh ${existing.product_count} produk.`
    );
  }

  try {
    await pool.query('DELETE FROM categories WHERE id = ?', [id]);
  } catch (error) {
    if (error?.errno === 1451 || error?.code === 'ER_ROW_IS_REFERENCED_2') {
      return fail(
        res,
        409,
        'Kategori tidak dapat dihapus karena masih digunakan oleh produk.'
      );
    }
    return next(error);
  }

  return res.json({
    success: true,
    data: { id, message: 'Kategori berhasil dihapus.' },
  });
});

export default router;
