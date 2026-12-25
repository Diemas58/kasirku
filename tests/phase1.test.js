import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import pool from '../server/config/db.js';

after(async () => {
  await pool.end();
});

function isValidEan13(code) {
  if (!/^\d{13}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(code[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10 === Number(code[12]);
}

const expectedColumns = {
  categories: ['id', 'name'],
  products: [
    'id',
    'category_id',
    'barcode',
    'name',
    'unit',
    'cost_price',
    'sell_price',
    'stock',
    'min_stock',
    'is_active',
  ],
  sale_items: [
    'id',
    'sale_id',
    'product_id',
    'product_name',
    'cost_price',
    'sell_price',
    'qty',
    'subtotal',
  ],
  sales: [
    'id',
    'invoice_no',
    'request_id',
    'user_id',
    'subtotal',
    'discount',
    'total',
    'payment_method',
    'paid_amount',
    'change_amount',
    'status',
    'void_reason',
    'voided_by',
    'voided_at',
    'created_at',
  ],
  settings: ['id', 'store_name', 'address', 'receipt_note'],
  stock_movements: [
    'id',
    'product_id',
    'user_id',
    'type',
    'qty_change',
    'note',
    'created_at',
  ],
  users: [
    'id',
    'name',
    'username',
    'password_hash',
    'role',
    'is_active',
    'created_at',
  ],
};

test('koneksi aktif memakai database kasir_db', async () => {
  const [rows] = await pool.query('SELECT DATABASE() AS db');
  assert.equal(rows[0].db, 'kasir_db');
});

test('tabel, kolom, engine, foreign key, dan indeks sesuai PRD', async () => {
  const [tables] = await pool.query(
    `SELECT table_name AS name, engine, table_collation AS collation
     FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'
     ORDER BY table_name`
  );

  assert.deepEqual(
    tables.map((row) => row.name).sort(),
    Object.keys(expectedColumns).sort()
  );

  for (const table of tables) {
    assert.equal(table.engine, 'InnoDB', `${table.name} harus memakai InnoDB`);
    assert.match(
      table.collation,
      /^utf8mb4/,
      `${table.name} harus memakai utf8mb4`
    );
  }

  for (const [tableName, columns] of Object.entries(expectedColumns)) {
    const [rows] = await pool.query(
      `SELECT column_name AS name
       FROM information_schema.columns
       WHERE table_schema = DATABASE() AND table_name = ?
       ORDER BY ordinal_position`,
      [tableName]
    );
    assert.deepEqual(
      rows.map((row) => row.name),
      columns,
      `kolom tabel ${tableName} tidak sesuai PRD`
    );
  }

  const [foreignKeys] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.table_constraints
     WHERE table_schema = DATABASE() AND constraint_type = 'FOREIGN KEY'`
  );
  assert.equal(Number(foreignKeys[0].total), 7);

  const [salesIndex] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.statistics
     WHERE table_schema = DATABASE()
       AND table_name = 'sales'
       AND index_name = 'idx_sales_date'`
  );
  assert.equal(Number(salesIndex[0].total), 2);

  const [uniqueRequest] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.statistics
     WHERE table_schema = DATABASE()
       AND table_name = 'sales'
       AND column_name = 'request_id'
       AND non_unique = 0`
  );
  assert.equal(Number(uniqueRequest[0].total), 1);
});

test('seed pengguna admin dan kasir memakai hash bcrypt cost 12', async () => {
  const [rows] = await pool.query(
    `SELECT id, name, username, password_hash, role, is_active
     FROM users
     WHERE username IN ('admin', 'kasir')
     ORDER BY username`
  );

  assert.equal(rows.length, 2);

  const admin = rows.find((row) => row.username === 'admin');
  const kasir = rows.find((row) => row.username === 'kasir');

  assert.ok(admin);
  assert.ok(kasir);
  assert.equal(admin.id, 1);
  assert.equal(admin.name, 'Administrator');
  assert.equal(admin.role, 'admin');
  assert.equal(Boolean(admin.is_active), true);

  assert.equal(kasir.id, 2);
  assert.equal(kasir.name, 'Kasir Toko');
  assert.equal(kasir.role, 'cashier');
  assert.equal(Boolean(kasir.is_active), true);

  for (const user of [admin, kasir]) {
    assert.match(user.password_hash, /^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/);
  }
});

test('seed 10 produk memiliki barcode EAN-13 valid dan unik', async () => {
  const [rows] = await pool.query(
    `SELECT p.id, p.barcode, p.name, p.unit, p.cost_price, p.sell_price,
            p.stock, p.min_stock, p.is_active, p.category_id,
            c.name AS category_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.id BETWEEN 1 AND 10
     ORDER BY p.id`
  );

  assert.equal(rows.length, 10);
  assert.equal(new Set(rows.map((row) => row.barcode)).size, 10);

  for (const product of rows) {
    assert.match(product.barcode, /^\d{13}$/);
    assert.equal(
      isValidEan13(product.barcode),
      true,
      `barcode ${product.barcode} tidak valid`
    );
    assert.ok(product.name.length > 0);
    assert.ok(product.unit.length > 0);
    assert.ok(product.category_name);
    assert.ok(product.cost_price >= 0);
    assert.ok(product.sell_price >= product.cost_price);
    assert.ok(product.stock >= 0);
    assert.ok(product.min_stock >= 0);
    assert.equal(Boolean(product.is_active), true);
  }
});

test('seed kategori dan pengaturan toko tersedia', async () => {
  const [categories] = await pool.query(
    'SELECT id, name FROM categories WHERE id BETWEEN 1 AND 4 ORDER BY id'
  );
  assert.deepEqual(
    categories.map((row) => row.name),
    ['Minuman', 'Makanan Ringan', 'Sembako', 'Perawatan Diri']
  );

  const [settings] = await pool.query(
    'SELECT id, store_name, address, receipt_note FROM settings WHERE id = 1'
  );
  assert.equal(settings.length, 1);
  assert.equal(settings[0].store_name, 'Toko KasirKu');
  assert.equal(settings[0].address, '');
  assert.equal(settings[0].receipt_note, 'Terima kasih telah berbelanja.');
});
