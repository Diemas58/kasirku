import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { createApp } from '../server/app.js';
import pool from '../server/config/db.js';

let server;
let baseUrl;
let suffix;
const fixtures = {};

function listen(app) {
  return new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
}

function closeServer(instance) {
  return new Promise((resolve) => {
    instance.close(resolve);
    instance.closeAllConnections?.();
  });
}

function cookieFrom(response) {
  const header = response.headers.get('set-cookie');
  return header ? header.split(';')[0] : null;
}

async function requestJson(
  path,
  { method = 'GET', body, cookie, accept = 'application/json' } = {}
) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    redirect: 'manual',
    headers: {
      Accept: accept,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  return { status: response.status, body: json, text, headers: response.headers };
}

async function createUser(prefix, role) {
  const user = {
    name: `Uji F3 ${role}`,
    username: `ujif3${suffix}${prefix}`,
    password: randomBytes(14).toString('base64url'),
  };
  const hash = await bcrypt.hash(user.password, 4);
  const [result] = await pool.query(
    `INSERT INTO users (name, username, password_hash, role, is_active)
     VALUES (?, ?, ?, ?, TRUE)`,
    [user.name, user.username, hash, role]
  );
  user.id = result.insertId;
  return user;
}

async function login(user) {
  const response = await requestJson('/api/auth/login', {
    method: 'POST',
    body: { username: user.username, password: user.password },
  });
  assert.equal(response.status, 200, `login ${user.username} gagal`);
  const cookie = cookieFrom(response);
  assert.ok(cookie);
  return cookie;
}

async function createCategoryDirect(label) {
  const name = `Uji F3 ${suffix} ${label}`;
  const [result] = await pool.query(
    'INSERT INTO categories (name) VALUES (?)',
    [name]
  );
  return { id: result.insertId, name };
}

let barcodeSeq = 0;
function nextBarcode() {
  barcodeSeq += 1;
  return `${fixtures.barcodePrefix}-${String(barcodeSeq).padStart(3, '0')}`;
}

async function createProduct(overrides = {}) {
  const payload = {
    name: `Produk Uji ${barcodeSeq + 1}`,
    barcode: nextBarcode(),
    category_id: fixtures.catA.id,
    unit: 'pcs',
    cost_price: 1000,
    sell_price: 1500,
    stock: 10,
    min_stock: 2,
    ...overrides,
  };

  return requestJson('/api/products', {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: payload,
  });
}

async function productExists(id) {
  const [rows] = await pool.query('SELECT id FROM products WHERE id = ?', [id]);
  return rows.length > 0;
}

before(async () => {
  suffix = randomBytes(4).toString('hex');
  fixtures.barcodePrefix = `UJI${suffix.toUpperCase()}`;

  fixtures.admin = await createUser('admin', 'admin');
  fixtures.kasir = await createUser('kasir', 'cashier');
  fixtures.catA = await createCategoryDirect('A');
  fixtures.catB = await createCategoryDirect('B');

  server = await listen(createApp());
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  fixtures.adminCookie = await login(fixtures.admin);
  fixtures.kasirCookie = await login(fixtures.kasir);
});

after(async () => {
  if (server) {
    await closeServer(server);
  }

  const [users] = await pool.query(
    'SELECT id FROM users WHERE username LIKE ?',
    [`ujif3${suffix}%`]
  );
  const [products] = await pool.query(
    'SELECT id FROM products WHERE barcode LIKE ?',
    [`${fixtures.barcodePrefix}%`]
  );
  const [categories] = await pool.query(
    'SELECT id FROM categories WHERE name LIKE ?',
    [`Uji F3 ${suffix}%`]
  );

  const userIds = users.map((row) => row.id);
  const productIds = products.map((row) => row.id);
  const categoryIds = categories.map((row) => row.id);

  if (productIds.length > 0 || userIds.length > 0) {
    const clauses = [];
    const params = [];
    if (productIds.length > 0) {
      clauses.push(
        `product_id IN (${productIds.map(() => '?').join(', ')})`
      );
      params.push(...productIds);
    }
    if (userIds.length > 0) {
      clauses.push(`user_id IN (${userIds.map(() => '?').join(', ')})`);
      params.push(...userIds);
    }
    await pool.query(
      `DELETE FROM stock_movements WHERE ${clauses.join(' OR ')}`,
      params
    );
  }

  if (productIds.length > 0) {
    await pool.query(
      `DELETE FROM products WHERE id IN (${productIds.map(() => '?').join(', ')})`,
      productIds
    );
  }
  if (categoryIds.length > 0) {
    await pool.query(
      `DELETE FROM categories WHERE id IN (${categoryIds.map(() => '?').join(', ')})`,
      categoryIds
    );
  }
  if (userIds.length > 0) {
    await pool.query(
      `DELETE FROM users WHERE id IN (${userIds.map(() => '?').join(', ')})`,
      userIds
    );
  }

  await pool.end();
});

test('halaman produk dan seluruh endpoint produk/kategori menolak tanpa sesi', async () => {
  const page = await requestJson('/pages/products.html', {
    accept: 'text/html',
  });
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), '/?perlu=masuk');

  const requests = [
    ['GET', '/api/products'],
    ['GET', '/api/products/barcode/8990000000013'],
    ['POST', '/api/products', {}],
    ['PUT', '/api/products/1', {}],
    ['POST', '/api/products/1/stock', {}],
    ['GET', '/api/categories'],
    ['POST', '/api/categories', {}],
    ['PUT', '/api/categories/1', {}],
    ['DELETE', '/api/categories/1'],
  ];

  for (const [method, path, body] of requests) {
    const response = await requestJson(path, { method, body });
    assert.equal(response.status, 401, `${method} ${path} harus 401`);
    assert.equal(response.body.success, false);
    assert.equal(typeof response.body.message, 'string');
  }
});

test('admin dapat membuka halaman produk dan tautan dari dashboard', async () => {
  const page = await requestJson('/pages/products.html', {
    cookie: fixtures.adminCookie,
    accept: 'text/html',
  });

  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.match(page.text, /<html lang="id">/);
  assert.match(page.text, /data-page="products"/);
  assert.match(page.text, /Kelola produk/);
  assert.match(page.text, /id="dialog-produk"/);
  assert.match(page.text, /id="dialog-stok"/);
  assert.match(page.text, /id="dialog-kategori"/);
  assert.match(page.text, /\/js\/products\.js/);
  assert.match(page.text, /Kelola kategori/);

  const dashboard = await requestJson('/pages/dashboard.html', {
    cookie: fixtures.adminCookie,
    accept: 'text/html',
  });
  assert.equal(dashboard.status, 200);
  assert.match(dashboard.text, /href="\/pages\/products\.html"/);
});

test('kasir dapat membaca produk tanpa harga beli, tetapi ditolak di halaman dan endpoint admin', async () => {
  const active = await createProduct({ name: `Aktif ${suffix}` });
  const inactive = await createProduct({
    name: `Nonaktif ${suffix}`,
    is_active: false,
  });
  assert.equal(active.status, 201);
  assert.equal(inactive.status, 201);

  const page = await requestJson('/pages/products.html', {
    accept: 'text/html',
    cookie: fixtures.kasirCookie,
  });
  assert.equal(page.status, 403);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(page.text, /Akses ditolak/);
  assert.match(page.text, /href="\/pages\/kasir\.html"/);

  const list = await requestJson('/api/products', {
    cookie: fixtures.kasirCookie,
  });
  assert.equal(list.status, 200);
  assert.equal(list.body.success, true);
  assert.ok(Array.isArray(list.body.data));
  assert.ok(list.body.data.some((product) => product.id === active.body.data.id));
  assert.equal(
    list.body.data.some((product) => product.id === inactive.body.data.id),
    false,
    'kasir tidak boleh melihat produk nonaktif'
  );

  for (const product of list.body.data) {
    assert.equal('cost_price' in product, false);
    assert.equal(typeof product.is_active, 'boolean');
  }
  assert.doesNotMatch(JSON.stringify(list.body), /cost_price/);

  const search = await requestJson(
    `/api/products?q=${encodeURIComponent(`Aktif ${suffix}`)}`,
    { cookie: fixtures.kasirCookie }
  );
  assert.equal(search.status, 200);
  assert.equal(search.body.data.length, 1);
  assert.equal(search.body.data[0].id, active.body.data.id);
  assert.equal('cost_price' in search.body.data[0], false);

  const wildcard = await requestJson('/api/products?q=%25', {
    cookie: fixtures.kasirCookie,
  });
  assert.equal(wildcard.status, 200);
  assert.equal(wildcard.body.data.length, 0);

  const byCategory = await requestJson(
    `/api/products?category_id=${fixtures.catA.id}`,
    { cookie: fixtures.kasirCookie }
  );
  assert.equal(byCategory.status, 200);
  assert.ok(
    byCategory.body.data.every(
      (product) => product.category_id === fixtures.catA.id
    )
  );

  const barcodeActive = await requestJson(
    `/api/products/barcode/${active.body.data.barcode}`,
    { cookie: fixtures.kasirCookie }
  );
  assert.equal(barcodeActive.status, 200);
  assert.equal(barcodeActive.body.data.id, active.body.data.id);
  assert.equal('cost_price' in barcodeActive.body.data, false);

  const barcodeInactive = await requestJson(
    `/api/products/barcode/${inactive.body.data.barcode}`,
    { cookie: fixtures.kasirCookie }
  );
  assert.equal(barcodeInactive.status, 404);

  const adminBarcodeInactive = await requestJson(
    `/api/products/barcode/${inactive.body.data.barcode}`,
    { cookie: fixtures.adminCookie }
  );
  assert.equal(adminBarcodeInactive.status, 200);
  assert.equal(adminBarcodeInactive.body.data.id, inactive.body.data.id);
  assert.equal(typeof adminBarcodeInactive.body.data.cost_price, 'number');

  const forbidden = [
    ['POST', '/api/products', { name: 'X', barcode: nextBarcode(), sell_price: 1 }],
    ['PUT', `/api/products/${active.body.data.id}`, { name: 'Diubah kasir' }],
    ['POST', `/api/products/${active.body.data.id}/stock`, { type: 'in', qty: 1 }],
    ['GET', '/api/categories'],
    ['POST', '/api/categories', { name: `Kasir ${suffix}` }],
    ['PUT', `/api/categories/${fixtures.catA.id}`, { name: 'Diubah kasir' }],
    ['DELETE', `/api/categories/${fixtures.catA.id}`],
  ];

  for (const [method, path, body] of forbidden) {
    const response = await requestJson(path, {
      method,
      cookie: fixtures.kasirCookie,
      body,
    });
    assert.equal(response.status, 403, `${method} ${path} harus 403`);
    assert.equal(response.body.success, false);
  }

  const [row] = await pool.query(
    'SELECT name FROM products WHERE id = ?',
    [active.body.data.id]
  );
  assert.equal(row[0].name, `Aktif ${suffix}`);
});

test('admin dapat mencari, memfilter, dan melihat harga beli produk', async () => {
  const active = await createProduct({ name: `Cari Admin ${suffix}` });
  const inactive = await createProduct({
    name: `Cari Nonaktif ${suffix}`,
    is_active: false,
  });

  const all = await requestJson(
    `/api/products?q=${encodeURIComponent(`Cari`)}`,
    { cookie: fixtures.adminCookie }
  );
  assert.equal(all.status, 200);
  const ids = all.body.data.map((product) => product.id);
  assert.ok(ids.includes(active.body.data.id));
  assert.ok(ids.includes(inactive.body.data.id));
  for (const product of all.body.data) {
    assert.equal(typeof product.cost_price, 'number');
    assert.equal(typeof product.sell_price, 'number');
  }

  const activeOnly = await requestJson('/api/products?status=active', {
    cookie: fixtures.adminCookie,
  });
  assert.equal(activeOnly.status, 200);
  assert.ok(
    activeOnly.body.data.every((product) => product.is_active === true)
  );
  assert.ok(
    activeOnly.body.data.some((product) => product.id === active.body.data.id)
  );
  assert.equal(
    activeOnly.body.data.some(
      (product) => product.id === inactive.body.data.id
    ),
    false
  );

  const inactiveOnly = await requestJson('/api/products?status=inactive', {
    cookie: fixtures.adminCookie,
  });
  assert.equal(inactiveOnly.status, 200);
  assert.ok(
    inactiveOnly.body.data.every((product) => product.is_active === false)
  );
  assert.ok(
    inactiveOnly.body.data.some(
      (product) => product.id === inactive.body.data.id
    )
  );

  for (const [path, expected] of [
    ['/api/products?status=hapus', 400],
    ['/api/products?category_id=abc', 400],
    ['/api/products?category_id=0', 400],
    [`/api/products?q=${'x'.repeat(101)}`, 400],
    ['/api/products/barcode/abc/', 404],
    [`/api/products/barcode/${'x'.repeat(65)}`, 400],
  ]) {
    const response = await requestJson(path, {
      cookie: fixtures.adminCookie,
    });
    assert.equal(response.status, expected, `${path} harus ${expected}`);
  }

  const missing = await requestJson('/api/products/barcode/TIDAK-ADA', {
    cookie: fixtures.adminCookie,
  });
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.body, {
    success: false,
    message: 'Produk dengan barcode tersebut tidak ditemukan.',
  });
});

test('admin dapat menambah produk dengan nilai lengkap maupun default', async () => {
  const barcode = nextBarcode();
  const payload = {
    name: `Produk Lengkap ${suffix}`,
    barcode,
    category_id: fixtures.catB.id,
    unit: 'botol',
    cost_price: 2500,
    sell_price: 4000,
    stock: 12,
    min_stock: 3,
    is_active: true,
  };

  const response = await requestJson('/api/products', {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: payload,
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.success, true);
  const product = response.body.data;
  assert.equal(typeof product.id, 'number');
  assert.deepEqual(product, {
    id: product.id,
    barcode,
    name: payload.name,
    category_id: fixtures.catB.id,
    category_name: fixtures.catB.name,
    unit: 'botol',
    cost_price: 2500,
    sell_price: 4000,
    stock: 12,
    min_stock: 3,
    is_active: true,
  });

  const [rows] = await pool.query(
    `SELECT category_id, barcode, name, unit, cost_price, sell_price, stock, min_stock, is_active
     FROM products WHERE id = ?`,
    [product.id]
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].barcode, barcode);
  assert.equal(rows[0].name, payload.name);
  assert.equal(Number(rows[0].stock), 12);
  assert.equal(Boolean(rows[0].is_active), true);

  const [movements] = await pool.query(
    `SELECT user_id, type, qty_change, note
     FROM stock_movements WHERE product_id = ?`,
    [product.id]
  );
  assert.equal(movements.length, 1);
  assert.equal(movements[0].user_id, fixtures.admin.id);
  assert.equal(movements[0].type, 'in');
  assert.equal(Number(movements[0].qty_change), 12);
  assert.equal(movements[0].note, 'Stok awal produk');

  const minimal = await requestJson('/api/products', {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: {
      name: `Produk Minimal ${suffix}`,
      barcode: nextBarcode(),
      sell_price: 1000,
    },
  });
  assert.equal(minimal.status, 201);
  assert.deepEqual(
    {
      category_id: minimal.body.data.category_id,
      category_name: minimal.body.data.category_name,
      unit: minimal.body.data.unit,
      cost_price: minimal.body.data.cost_price,
      sell_price: minimal.body.data.sell_price,
      stock: minimal.body.data.stock,
      min_stock: minimal.body.data.min_stock,
      is_active: minimal.body.data.is_active,
    },
    {
      category_id: null,
      category_name: null,
      unit: 'pcs',
      cost_price: 0,
      sell_price: 1000,
      stock: 0,
      min_stock: 5,
      is_active: true,
    }
  );

  const [zeroMovements] = await pool.query(
    'SELECT id FROM stock_movements WHERE product_id = ?',
    [minimal.body.data.id]
  );
  assert.equal(zeroMovements.length, 0);
});

test('barcode ganda ditolak dengan menyebut produk yang sudah memakainya', async () => {
  const first = await createProduct({ name: `Pemilik Barcode ${suffix}` });
  assert.equal(first.status, 201);

  const duplicate = await requestJson('/api/products', {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: {
      name: 'Produk Duplikat',
      barcode: first.body.data.barcode,
      sell_price: 2000,
    },
  });

  assert.equal(duplicate.status, 409);
  assert.deepEqual(duplicate.body, {
    success: false,
    message: `Barcode sudah digunakan oleh produk "Pemilik Barcode ${suffix}".`,
  });

  const [rows] = await pool.query(
    'SELECT id, name FROM products WHERE barcode = ?',
    [first.body.data.barcode]
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, `Pemilik Barcode ${suffix}`);
});

test('dua permintaan tambah produk dengan barcode sama bersamaan hanya berhasil satu', async () => {
  const barcode = nextBarcode();

  const [left, right] = await Promise.all([
    requestJson('/api/products', {
      method: 'POST',
      cookie: fixtures.adminCookie,
      body: { name: `Serentak A ${suffix}`, barcode, sell_price: 1000 },
    }),
    requestJson('/api/products', {
      method: 'POST',
      cookie: fixtures.adminCookie,
      body: { name: `Serentak B ${suffix}`, barcode, sell_price: 1000 },
    }),
  ]);

  const statuses = [left.status, right.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409]);

  const conflict = left.status === 409 ? left : right;
  const winner = left.status === 201 ? left : right;
  assert.equal(conflict.body.success, false);
  assert.match(
    conflict.body.message,
    new RegExp(`Barcode sudah digunakan oleh produk "${winner.body.data.name}".`)
  );

  const [rows] = await pool.query(
    'SELECT id FROM products WHERE barcode = ?',
    [barcode]
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, winner.body.data.id);
});

test('validasi input produk menolak data tidak valid tanpa menyimpan', async () => {
  const valid = {
    name: `Validasi ${suffix}`,
    barcode: nextBarcode(),
    category_id: fixtures.catA.id,
    unit: 'pcs',
    cost_price: 1000,
    sell_price: 1500,
    stock: 5,
    min_stock: 1,
    is_active: true,
  };

  const cases = [
    { ...valid, name: '' },
    { ...valid, name: 'x'.repeat(151) },
    { ...valid, barcode: '' },
    { ...valid, barcode: 'x'.repeat(65) },
    { ...valid, barcode: 'AB\u0001CD' },
    { ...valid, unit: '' },
    { ...valid, unit: 'x'.repeat(21) },
    { ...valid, sell_price: undefined },
    { ...valid, sell_price: -1 },
    { ...valid, sell_price: 1500.5 },
    { ...valid, cost_price: -1 },
    { ...valid, stock: -1 },
    { ...valid, stock: 1.5 },
    { ...valid, min_stock: -1 },
    { ...valid, min_stock: 1_000_000_001 },
    { ...valid, category_id: 'abc' },
    { ...valid, category_id: 999_999_999 },
    { ...valid, is_active: 'ya' },
  ];

  for (const body of cases) {
    const response = await requestJson('/api/products', {
      method: 'POST',
      cookie: fixtures.adminCookie,
      body,
    });
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(response.body.success, false);
    assert.equal(typeof response.body.message, 'string');
  }

  const [rows] = await pool.query(
    'SELECT id FROM products WHERE name = ? OR barcode = ?',
    [valid.name, valid.barcode]
  );
  assert.equal(rows.length, 0);
});

test('admin dapat mengubah produk dan tetap menolak barcode ganda serta ubah stok langsung', async () => {
  const product = await createProduct({
    name: `Akan Diubah ${suffix}`,
    stock: 8,
    cost_price: 1000,
    sell_price: 1500,
  });
  assert.equal(product.status, 201);
  const id = product.body.data.id;

  const other = await createProduct({ name: `Produk Lain ${suffix}` });
  assert.equal(other.status, 201);

  const newBarcode = nextBarcode();
  const updated = await requestJson(`/api/products/${id}`, {
    method: 'PUT',
    cookie: fixtures.adminCookie,
    body: {
      name: `Sudah Diubah ${suffix}`,
      barcode: newBarcode,
      category_id: fixtures.catB.id,
      unit: 'pack',
      cost_price: 1200,
      sell_price: 1800,
      min_stock: 4,
      is_active: false,
    },
  });

  assert.equal(updated.status, 200);
  assert.deepEqual(updated.body.data, {
    id,
    barcode: newBarcode,
    name: `Sudah Diubah ${suffix}`,
    category_id: fixtures.catB.id,
    category_name: fixtures.catB.name,
    unit: 'pack',
    cost_price: 1200,
    sell_price: 1800,
    stock: 8,
    min_stock: 4,
    is_active: false,
  });

  const partial = await requestJson(`/api/products/${id}`, {
    method: 'PUT',
    cookie: fixtures.adminCookie,
    body: { is_active: true, category_id: null },
  });
  assert.equal(partial.status, 200);
  assert.equal(partial.body.data.is_active, true);
  assert.equal(partial.body.data.category_id, null);
  assert.equal(partial.body.data.category_name, null);
  assert.equal(partial.body.data.name, `Sudah Diubah ${suffix}`);
  assert.equal(partial.body.data.stock, 8);

  const duplicate = await requestJson(`/api/products/${id}`, {
    method: 'PUT',
    cookie: fixtures.adminCookie,
    body: { barcode: other.body.data.barcode },
  });
  assert.equal(duplicate.status, 409);
  assert.deepEqual(duplicate.body, {
    success: false,
    message: `Barcode sudah digunakan oleh produk "Produk Lain ${suffix}".`,
  });

  const directStock = await requestJson(`/api/products/${id}`, {
    method: 'PUT',
    cookie: fixtures.adminCookie,
    body: { stock: 99 },
  });
  assert.equal(directStock.status, 400);
  assert.match(directStock.body.message, /Gunakan penyesuaian stok/);

  const sameStock = await requestJson(`/api/products/${id}`, {
    method: 'PUT',
    cookie: fixtures.adminCookie,
    body: { stock: 8, min_stock: 5 },
  });
  assert.equal(sameStock.status, 200);
  assert.equal(sameStock.body.data.stock, 8);
  assert.equal(sameStock.body.data.min_stock, 5);

  const invalidId = await requestJson('/api/products/abc', {
    method: 'PUT',
    cookie: fixtures.adminCookie,
    body: { name: 'X' },
  });
  assert.equal(invalidId.status, 400);

  const missing = await requestJson('/api/products/999999999', {
    method: 'PUT',
    cookie: fixtures.adminCookie,
    body: { name: 'X' },
  });
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.body, {
    success: false,
    message: 'Produk tidak ditemukan.',
  });

  const [rows] = await pool.query(
    'SELECT name, barcode, stock FROM products WHERE id = ?',
    [id]
  );
  assert.equal(rows[0].name, `Sudah Diubah ${suffix}`);
  assert.equal(rows[0].barcode, newBarcode);
  assert.equal(Number(rows[0].stock), 8);
});

test('penyesuaian stok mencatat riwayat dan menolak stok negatif', async () => {
  const created = await createProduct({
    name: `Stok Uji ${suffix}`,
    stock: 10,
  });
  assert.equal(created.status, 201);
  const id = created.body.data.id;

  let response = await requestJson(`/api/products/${id}/stock`, {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: { type: 'in', qty: 5, note: 'Restok dari pemasok' },
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.data.stock, 15);

  response = await requestJson(`/api/products/${id}/stock`, {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: { type: 'in', qty: 2 },
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.data.stock, 17);

  response = await requestJson(`/api/products/${id}/stock`, {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: { type: 'adjust', qty: -4, note: 'Rusak kemasan' },
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.data.stock, 13);

  response = await requestJson(`/api/products/${id}/stock`, {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: { type: 'adjust', qty: 3, note: 'Koreksi hitung' },
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.data.stock, 16);

  const [movementsBefore] = await pool.query(
    'SELECT COUNT(*) AS total FROM stock_movements WHERE product_id = ?',
    [id]
  );

  const tooMuch = await requestJson(`/api/products/${id}/stock`, {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: { type: 'adjust', qty: -100, note: 'Stok opname' },
  });
  assert.equal(tooMuch.status, 400);
  assert.deepEqual(tooMuch.body, {
    success: false,
    message: `Stok Stok Uji ${suffix} tidak cukup. Sisa stok: 16.`,
  });

  const invalidCases = [
    { type: 'adjust', qty: -1 },
    { type: 'adjust', qty: 0, note: 'Nol' },
    { type: 'adjust', qty: 1.5, note: 'Pecahan' },
    { type: 'in', qty: -1 },
    { type: 'in', qty: 0 },
    { type: 'sale', qty: 1, note: 'Tidak boleh' },
    { type: 'in', qty: 1, note: 'x'.repeat(256) },
  ];

  for (const body of invalidCases) {
    const result = await requestJson(`/api/products/${id}/stock`, {
      method: 'POST',
      cookie: fixtures.adminCookie,
      body,
    });
    assert.equal(result.status, 400, JSON.stringify(body));
    assert.equal(result.body.success, false);
  }

  const missing = await requestJson('/api/products/999999999/stock', {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: { type: 'in', qty: 1 },
  });
  assert.equal(missing.status, 404);

  const invalidId = await requestJson('/api/products/abc/stock', {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: { type: 'in', qty: 1 },
  });
  assert.equal(invalidId.status, 400);

  const [productRows] = await pool.query(
    'SELECT stock FROM products WHERE id = ?',
    [id]
  );
  assert.equal(Number(productRows[0].stock), 16);

  const [movements] = await pool.query(
    `SELECT user_id, type, qty_change, note
     FROM stock_movements WHERE product_id = ? ORDER BY id ASC`,
    [id]
  );
  assert.equal(
    movements.length,
    Number(movementsBefore[0].total),
    'percobaan gagal tidak boleh menambah riwayat stok'
  );
  assert.equal(movements.length, 5);
  assert.deepEqual(
    movements.map((row) => ({
      type: row.type,
      qty: Number(row.qty_change),
      note: row.note,
      userId: row.user_id,
    })),
    [
      { type: 'in', qty: 10, note: 'Stok awal produk', userId: fixtures.admin.id },
      { type: 'in', qty: 5, note: 'Restok dari pemasok', userId: fixtures.admin.id },
      { type: 'in', qty: 2, note: 'Stok masuk', userId: fixtures.admin.id },
      { type: 'adjust', qty: -4, note: 'Rusak kemasan', userId: fixtures.admin.id },
      { type: 'adjust', qty: 3, note: 'Koreksi hitung', userId: fixtures.admin.id },
    ]
  );
});

test('admin dapat menambah, mengubah, dan menghapus kategori yang tidak dipakai', async () => {
  const name = `Uji F3 ${suffix} Kategori Baru`;

  let response = await requestJson('/api/categories', {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: { name },
  });
  assert.equal(response.status, 201);
  assert.equal(response.body.success, true);
  const categoryId = response.body.data.id;
  assert.deepEqual(response.body.data, {
    id: categoryId,
    name,
    product_count: 0,
  });

  const duplicate = await requestJson('/api/categories', {
    method: 'POST',
    cookie: fixtures.adminCookie,
    body: { name },
  });
  assert.equal(duplicate.status, 409);
  assert.deepEqual(duplicate.body, {
    success: false,
    message: `Kategori "${name}" sudah ada.`,
  });

  for (const body of [{}, { name: '   ' }, { name: 'x'.repeat(101) }, { name: 123 }]) {
    const invalid = await requestJson('/api/categories', {
      method: 'POST',
      cookie: fixtures.adminCookie,
      body,
    });
    assert.equal(invalid.status, 400);
  }

  const list = await requestJson('/api/categories', {
    cookie: fixtures.adminCookie,
  });
  assert.equal(list.status, 200);
  assert.ok(list.body.data.every((item) => typeof item.product_count === 'number'));
  const createdRow = list.body.data.find((item) => item.id === categoryId);
  assert.ok(createdRow);
  assert.equal(createdRow.product_count, 0);

  const renamedName = `Uji F3 ${suffix} Kategori Ubah`;
  response = await requestJson(`/api/categories/${categoryId}`, {
    method: 'PUT',
    cookie: fixtures.adminCookie,
    body: { name: renamedName },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data, {
    id: categoryId,
    name: renamedName,
    product_count: 0,
  });

  const renameDuplicate = await requestJson(`/api/categories/${categoryId}`, {
    method: 'PUT',
    cookie: fixtures.adminCookie,
    body: { name: fixtures.catA.name },
  });
  assert.equal(renameDuplicate.status, 409);
  assert.deepEqual(renameDuplicate.body, {
    success: false,
    message: `Kategori "${fixtures.catA.name}" sudah ada.`,
  });

  const renameMissing = await requestJson('/api/categories/999999999', {
    method: 'PUT',
    cookie: fixtures.adminCookie,
    body: { name: 'Tidak ada' },
  });
  assert.equal(renameMissing.status, 404);

  const renameInvalidId = await requestJson('/api/categories/abc', {
    method: 'PUT',
    cookie: fixtures.adminCookie,
    body: { name: 'Tidak ada' },
  });
  assert.equal(renameInvalidId.status, 400);

  const renameEmpty = await requestJson(`/api/categories/${categoryId}`, {
    method: 'PUT',
    cookie: fixtures.adminCookie,
    body: { name: '   ' },
  });
  assert.equal(renameEmpty.status, 400);

  response = await requestJson(`/api/categories/${categoryId}`, {
    method: 'DELETE',
    cookie: fixtures.adminCookie,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    success: true,
    data: { id: categoryId, message: 'Kategori berhasil dihapus.' },
  });

  const afterDelete = await requestJson('/api/categories', {
    cookie: fixtures.adminCookie,
  });
  assert.equal(
    afterDelete.body.data.some((item) => item.id === categoryId),
    false
  );

  const deleteMissing = await requestJson(`/api/categories/${categoryId}`, {
    method: 'DELETE',
    cookie: fixtures.adminCookie,
  });
  assert.equal(deleteMissing.status, 404);
});

test('kategori yang masih dipakai produk tidak dapat dihapus', async () => {
  const category = await createCategoryDirect('Dipakai');
  const product = await createProduct({
    name: `Produk Kategori Dipakai ${suffix}`,
    category_id: category.id,
  });
  assert.equal(product.status, 201);

  const response = await requestJson(`/api/categories/${category.id}`, {
    method: 'DELETE',
    cookie: fixtures.adminCookie,
  });
  assert.equal(response.status, 409);
  assert.deepEqual(response.body, {
    success: false,
    message:
      'Kategori tidak dapat dihapus karena masih digunakan oleh 1 produk.',
  });

  const [rows] = await pool.query('SELECT id FROM categories WHERE id = ?', [
    category.id,
  ]);
  assert.equal(rows.length, 1);
});
