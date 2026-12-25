import { Router } from 'express';
import pool from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

const MAX_MONEY = 999_999_999_999;
const MAX_STOCK = 1_000_000_000;
const MAX_BARCODE_LENGTH = 64;
const MAX_NOTE_LENGTH = 255;

const PRODUCT_SELECT = `
  SELECT
    p.id,
    p.category_id,
    c.name AS category_name,
    p.barcode,
    p.name,
    p.unit,
    p.cost_price,
    p.sell_price,
    p.stock,
    p.min_stock,
    p.is_active
  FROM products p
  LEFT JOIN categories c ON c.id = p.category_id`;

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

function parseSignedInt(value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^-?\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

function parseMoney(value) {
  const parsed = parseSignedInt(value);
  if (parsed === null || parsed < 0 || parsed > MAX_MONEY) return null;
  return parsed;
}

function parseStock(value) {
  const parsed = parseSignedInt(value);
  if (parsed === null || parsed < 0 || parsed > MAX_STOCK) return null;
  return parsed;
}

function parseBoolean(value) {
  if (typeof value === 'boolean') return value;
  if (value === 0 || value === 1) return Boolean(value);
  if (value === '0' || value === '1') return value === '1';
  return null;
}

function parseRequiredText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || text.length > maxLength) return null;
  return text;
}

function parseBarcode(value) {
  if (typeof value !== 'string') return null;
  const barcode = value.trim();
  if (!barcode || barcode.length > MAX_BARCODE_LENGTH) return null;
  if (/[\u0000-\u001f\u007f]/.test(barcode)) return null;
  return barcode;
}

function serializeProduct(row, role) {
  const product = {
    id: Number(row.id),
    barcode: row.barcode,
    name: row.name,
    category_id: row.category_id === null ? null : Number(row.category_id),
    category_name: row.category_name ?? null,
    unit: row.unit,
    sell_price: Number(row.sell_price),
    stock: Number(row.stock),
    min_stock: Number(row.min_stock),
    is_active: Boolean(row.is_active),
  };

  if (role === 'admin') {
    product.cost_price = Number(row.cost_price);
  }

  return product;
}

async function getProductById(executor, id) {
  const [rows] = await executor.query(
    `${PRODUCT_SELECT} WHERE p.id = ? LIMIT 1`,
    [id]
  );
  return rows[0] ?? null;
}

async function findBarcodeOwner(barcode, excludeId = null) {
  const params = [barcode];
  let sql =
    'SELECT id, name FROM products WHERE barcode = ?';
  if (excludeId !== null) {
    sql += ' AND id <> ?';
    params.push(excludeId);
  }
  sql += ' LIMIT 1';
  const [rows] = await pool.query(sql, params);
  return rows[0] ?? null;
}

function duplicateBarcodeMessage(owner) {
  return owner
    ? `Barcode sudah digunakan oleh produk "${owner.name}".`
    : 'Barcode sudah digunakan oleh produk lain.';
}

async function resolveCategoryId(rawValue) {
  if (rawValue === null || rawValue === '' || rawValue === undefined) {
    return { ok: true, value: null };
  }

  const id = parsePositiveInt(rawValue);
  if (!id) {
    return { ok: false, message: 'Kategori tidak valid.' };
  }

  const [rows] = await pool.query(
    'SELECT id FROM categories WHERE id = ? LIMIT 1',
    [id]
  );

  if (rows.length === 0) {
    return { ok: false, message: 'Kategori tidak ditemukan.' };
  }

  return { ok: true, value: id };
}

function escapeLikePattern(text) {
  return text.replace(/[\\%_]/g, '\\$&');
}

router.use(requireAuth);

router.get('/', async (req, res) => {
  const role = req.user.role;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  if (q.length > 100) {
    return fail(res, 400, 'Kata kunci pencarian maksimal 100 karakter.');
  }

  const conditions = [];
  const params = [];

  if (role === 'admin') {
    if (req.query.status !== undefined) {
      if (req.query.status !== 'active' && req.query.status !== 'inactive') {
        return fail(res, 400, 'Filter status tidak valid.');
      }
      conditions.push('p.is_active = ?');
      params.push(req.query.status === 'active' ? 1 : 0);
    }
  } else {
    conditions.push('p.is_active = TRUE');
  }

  if (req.query.category_id !== undefined && req.query.category_id !== '') {
    const categoryId = parsePositiveInt(req.query.category_id);
    if (!categoryId) {
      return fail(res, 400, 'Filter kategori tidak valid.');
    }
    conditions.push('p.category_id = ?');
    params.push(categoryId);
  }

  if (q) {
    const pattern = `%${escapeLikePattern(q)}%`;
    conditions.push('(p.name LIKE ? OR p.barcode LIKE ?)');
    params.push(pattern, pattern);
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(' AND ')}`
    : '';

  const [rows] = await pool.query(
    `${PRODUCT_SELECT}
     ${whereClause}
     ORDER BY p.name ASC, p.id ASC`,
    params
  );

  return res.json({
    success: true,
    data: rows.map((row) => serializeProduct(row, role)),
  });
});

router.get('/barcode/:code', async (req, res) => {
  const code =
    typeof req.params.code === 'string' ? req.params.code.trim() : '';

  if (!code || code.length > MAX_BARCODE_LENGTH) {
    return fail(res, 400, 'Barcode tidak valid.');
  }

  const activeFilter =
    req.user.role === 'admin' ? '' : ' AND p.is_active = TRUE';

  const [rows] = await pool.query(
    `${PRODUCT_SELECT}
     WHERE p.barcode = ?${activeFilter}
     LIMIT 1`,
    [code]
  );

  if (rows.length === 0) {
    return fail(res, 404, 'Produk dengan barcode tersebut tidak ditemukan.');
  }

  return res.json({
    success: true,
    data: serializeProduct(rows[0], req.user.role),
  });
});

router.post('/', requireRole('admin'), async (req, res, next) => {
  const body = isPlainObject(req.body) ? req.body : {};

  const name = parseRequiredText(body.name, 150);
  if (!name) {
    return fail(res, 400, 'Nama produk wajib diisi (maksimal 150 karakter).');
  }

  const barcode = parseBarcode(body.barcode);
  if (!barcode) {
    return fail(
      res,
      400,
      'Barcode wajib diisi (maksimal 64 karakter dan tanpa karakter kontrol).'
    );
  }

  const unit =
    body.unit === undefined || body.unit === null
      ? 'pcs'
      : parseRequiredText(body.unit, 20);
  if (!unit) {
    return fail(res, 400, 'Satuan wajib diisi (maksimal 20 karakter).');
  }

  const costPrice =
    body.cost_price === undefined ? 0 : parseMoney(body.cost_price);
  if (costPrice === null) {
    return fail(
      res,
      400,
      'Harga beli harus berupa bilangan bulat Rupiah antara 0 dan 999.999.999.999.'
    );
  }

  const sellPrice =
    body.sell_price === undefined ? null : parseMoney(body.sell_price);
  if (sellPrice === null) {
    return fail(
      res,
      400,
      'Harga jual wajib diisi dan harus berupa bilangan bulat Rupiah antara 0 dan 999.999.999.999.'
    );
  }

  const stock = body.stock === undefined ? 0 : parseStock(body.stock);
  if (stock === null) {
    return fail(
      res,
      400,
      'Stok harus berupa bilangan bulat antara 0 dan 1.000.000.000.'
    );
  }

  const minStock =
    body.min_stock === undefined ? 5 : parseStock(body.min_stock);
  if (minStock === null) {
    return fail(
      res,
      400,
      'Stok minimum harus berupa bilangan bulat antara 0 dan 1.000.000.000.'
    );
  }

  let isActive = true;
  if (body.is_active !== undefined) {
    isActive = parseBoolean(body.is_active);
    if (isActive === null) {
      return fail(res, 400, 'Status aktif tidak valid.');
    }
  }

  const category = await resolveCategoryId(body.category_id);
  if (!category.ok) {
    return fail(res, 400, category.message);
  }

  const duplicate = await findBarcodeOwner(barcode);
  if (duplicate) {
    return fail(res, 409, duplicateBarcodeMessage(duplicate));
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [result] = await connection.query(
      `INSERT INTO products
        (category_id, barcode, name, unit, cost_price, sell_price, stock, min_stock, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        category.value,
        barcode,
        name,
        unit,
        costPrice,
        sellPrice,
        stock,
        minStock,
        isActive ? 1 : 0,
      ]
    );

    const productId = result.insertId;

    if (stock > 0) {
      await connection.query(
        `INSERT INTO stock_movements (product_id, user_id, type, qty_change, note)
         VALUES (?, ?, 'in', ?, ?)`,
        [productId, req.user.id, stock, 'Stok awal produk']
      );
    }

    await connection.commit();
    connection.release();
    connection = null;

    const created = await getProductById(pool, productId);
    return res.status(201).json({
      success: true,
      data: serializeProduct(created, 'admin'),
    });
  } catch (error) {
    if (connection) {
      await connection.rollback().catch(() => {});
      connection.release();
    }

    if (error?.code === 'ER_DUP_ENTRY') {
      const owner = await findBarcodeOwner(barcode);
      return fail(res, 409, duplicateBarcodeMessage(owner));
    }

    return next(error);
  }
});

router.put('/:id', requireRole('admin'), async (req, res, next) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    return fail(res, 400, 'ID produk tidak valid.');
  }

  const body = isPlainObject(req.body) ? req.body : {};

  const existing = await getProductById(pool, id);
  if (!existing) {
    return fail(res, 404, 'Produk tidak ditemukan.');
  }

  const nextValues = {
    name: existing.name,
    barcode: existing.barcode,
    unit: existing.unit,
    cost_price: Number(existing.cost_price),
    sell_price: Number(existing.sell_price),
    min_stock: Number(existing.min_stock),
    is_active: Boolean(existing.is_active),
    category_id:
      existing.category_id === null ? null : Number(existing.category_id),
  };

  if ('name' in body) {
    const name = parseRequiredText(body.name, 150);
    if (!name) {
      return fail(res, 400, 'Nama produk wajib diisi (maksimal 150 karakter).');
    }
    nextValues.name = name;
  }

  if ('barcode' in body) {
    const barcode = parseBarcode(body.barcode);
    if (!barcode) {
      return fail(
        res,
        400,
        'Barcode wajib diisi (maksimal 64 karakter dan tanpa karakter kontrol).'
      );
    }
    nextValues.barcode = barcode;
  }

  if ('unit' in body) {
    const unit = parseRequiredText(body.unit, 20);
    if (!unit) {
      return fail(res, 400, 'Satuan wajib diisi (maksimal 20 karakter).');
    }
    nextValues.unit = unit;
  }

  if ('cost_price' in body) {
    const costPrice = parseMoney(body.cost_price);
    if (costPrice === null) {
      return fail(
        res,
        400,
        'Harga beli harus berupa bilangan bulat Rupiah antara 0 dan 999.999.999.999.'
      );
    }
    nextValues.cost_price = costPrice;
  }

  if ('sell_price' in body) {
    const sellPrice = parseMoney(body.sell_price);
    if (sellPrice === null) {
      return fail(
        res,
        400,
        'Harga jual wajib diisi dan harus berupa bilangan bulat Rupiah antara 0 dan 999.999.999.999.'
      );
    }
    nextValues.sell_price = sellPrice;
  }

  if ('min_stock' in body) {
    const minStock = parseStock(body.min_stock);
    if (minStock === null) {
      return fail(
        res,
        400,
        'Stok minimum harus berupa bilangan bulat antara 0 dan 1.000.000.000.'
      );
    }
    nextValues.min_stock = minStock;
  }

  if ('is_active' in body) {
    const isActive = parseBoolean(body.is_active);
    if (isActive === null) {
      return fail(res, 400, 'Status aktif tidak valid.');
    }
    nextValues.is_active = isActive;
  }

  if ('category_id' in body) {
    const category = await resolveCategoryId(body.category_id);
    if (!category.ok) {
      return fail(res, 400, category.message);
    }
    nextValues.category_id = category.value;
  }

  if ('stock' in body) {
    const stock = parseStock(body.stock);
    if (stock === null) {
      return fail(
        res,
        400,
        'Stok harus berupa bilangan bulat antara 0 dan 1.000.000.000.'
      );
    }
    if (stock !== Number(existing.stock)) {
      return fail(
        res,
        400,
        'Stok tidak dapat diubah dari form produk. Gunakan penyesuaian stok agar tercatat riwayatnya.'
      );
    }
  }

  const duplicate = await findBarcodeOwner(nextValues.barcode, id);
  if (duplicate) {
    return fail(res, 409, duplicateBarcodeMessage(duplicate));
  }

  try {
    await pool.query(
      `UPDATE products
       SET category_id = ?, barcode = ?, name = ?, unit = ?,
           cost_price = ?, sell_price = ?, min_stock = ?, is_active = ?
       WHERE id = ?`,
      [
        nextValues.category_id,
        nextValues.barcode,
        nextValues.name,
        nextValues.unit,
        nextValues.cost_price,
        nextValues.sell_price,
        nextValues.min_stock,
        nextValues.is_active ? 1 : 0,
        id,
      ]
    );
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      const owner = await findBarcodeOwner(nextValues.barcode, id);
      return fail(res, 409, duplicateBarcodeMessage(owner));
    }
    return next(error);
  }

  const updated = await getProductById(pool, id);
  return res.json({
    success: true,
    data: serializeProduct(updated, 'admin'),
  });
});

router.post('/:id/stock', requireRole('admin'), async (req, res, next) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    return fail(res, 400, 'ID produk tidak valid.');
  }

  const body = isPlainObject(req.body) ? req.body : {};
  const type =
    typeof body.type === 'string' ? body.type.trim().toLowerCase() : '';

  if (type !== 'in' && type !== 'adjust') {
    return fail(
      res,
      400,
      'Jenis perubahan stok harus "in" atau "adjust".'
    );
  }

  const qty = parseSignedInt(body.qty);
  if (qty === null || qty === 0) {
    return fail(
      res,
      400,
      type === 'in'
        ? 'Jumlah stok masuk harus berupa bilangan bulat lebih dari 0.'
        : 'Jumlah penyesuaian harus berupa bilangan bulat dan tidak boleh 0.'
    );
  }

  if (type === 'in' && qty < 0) {
    return fail(res, 400, 'Jumlah stok masuk harus lebih dari 0.');
  }

  if (Math.abs(qty) > MAX_STOCK) {
    return fail(res, 400, 'Jumlah perubahan stok terlalu besar.');
  }

  let note = null;
  if (body.note !== undefined && body.note !== null) {
    if (typeof body.note !== 'string') {
      return fail(res, 400, 'Catatan stok tidak valid.');
    }
    note = body.note.trim();
    if (note.length > MAX_NOTE_LENGTH) {
      return fail(res, 400, 'Catatan stok maksimal 255 karakter.');
    }
    if (!note) note = null;
  }

  if (type === 'adjust' && !note) {
    return fail(res, 400, 'Catatan alasan penyesuaian stok wajib diisi.');
  }

  if (type === 'in' && !note) {
    note = 'Stok masuk';
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [rows] = await connection.query(
      'SELECT id, name, stock FROM products WHERE id = ? FOR UPDATE',
      [id]
    );

    if (rows.length === 0) {
      await connection.rollback();
      connection.release();
      connection = null;
      return fail(res, 404, 'Produk tidak ditemukan.');
    }

    const current = rows[0];
    const currentStock = Number(current.stock);
    const newStock = currentStock + qty;

    if (newStock < 0) {
      await connection.rollback();
      connection.release();
      connection = null;
      return fail(
        res,
        400,
        `Stok ${current.name} tidak cukup. Sisa stok: ${currentStock}.`
      );
    }

    if (newStock > MAX_STOCK) {
      await connection.rollback();
      connection.release();
      connection = null;
      return fail(
        res,
        400,
        `Stok ${current.name} melebihi batas maksimum ${MAX_STOCK}.`
      );
    }

    await connection.query('UPDATE products SET stock = ? WHERE id = ?', [
      newStock,
      id,
    ]);

    await connection.query(
      `INSERT INTO stock_movements (product_id, user_id, type, qty_change, note)
       VALUES (?, ?, ?, ?, ?)`,
      [id, req.user.id, type, qty, note]
    );

    await connection.commit();
    connection.release();
    connection = null;

    const updated = await getProductById(pool, id);
    return res.json({
      success: true,
      data: serializeProduct(updated, 'admin'),
    });
  } catch (error) {
    if (connection) {
      await connection.rollback().catch(() => {});
      connection.release();
    }
    return next(error);
  }
});

export default router;
