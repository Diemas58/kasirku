import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { createApp } from '../server/app.js';
import pool from '../server/config/db.js';
import {
  getCookieOptions,
  getSessionOptions,
} from '../server/config/session.js';

let server;
let baseUrl;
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

function postJson(base, path, body, cookie) {
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

function getWithCookie(base, path, { cookie, redirect = 'follow' } = {}) {
  return fetch(`${base}${path}`, {
    redirect,
    headers: {
      Accept: 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
  });
}

async function buatPengguna(user, role, isActive) {
  const hash = await bcrypt.hash(user.password, 4);
  const [result] = await pool.query(
    `INSERT INTO users (name, username, password_hash, role, is_active)
     VALUES (?, ?, ?, ?, ?)`,
    [user.name, user.username, hash, role, isActive]
  );
  return result.insertId;
}

before(async () => {
  const suffix = randomBytes(4).toString('hex');

  fixtures.admin = {
    name: 'Admin Uji',
    username: `uji_admin_${suffix}`,
    password: randomBytes(14).toString('base64url'),
  };
  fixtures.kasir = {
    name: 'Kasir Uji',
    username: `uji_kasir_${suffix}`,
    password: randomBytes(14).toString('base64url'),
  };
  fixtures.nonaktif = {
    name: 'Nonaktif Uji',
    username: `uji_nonaktif_${suffix}`,
    password: randomBytes(14).toString('base64url'),
  };

  fixtures.admin.id = await buatPengguna(fixtures.admin, 'admin', true);
  fixtures.kasir.id = await buatPengguna(fixtures.kasir, 'cashier', true);
  fixtures.nonaktif.id = await buatPengguna(
    fixtures.nonaktif,
    'cashier',
    false
  );

  server = await listen(createApp());
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await closeServer(server);
  }

  const ids = Object.values(fixtures)
    .map((user) => user.id)
    .filter(Boolean);
  if (ids.length > 0) {
    const placeholders = ids.map(() => '?').join(', ');
    await pool.query(`DELETE FROM users WHERE id IN (${placeholders})`, ids);
  }

  await pool.end();
});

test('halaman login dapat diakses tanpa sesi', async () => {
  const response = await fetch(`${baseUrl}/`);
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(html, /<html lang="id">/);
  assert.match(html, /Masuk ke akun Anda/);
  assert.match(html, /id="form-login"/);
  assert.match(html, /id="toggle-password"/);
});

test('API dan halaman terproteksi menolak permintaan tanpa sesi', async () => {
  for (const endpoint of ['/api/auth/me', '/api/users']) {
    const response = await getWithCookie(baseUrl, endpoint);
    const body = await response.json();

    assert.equal(response.status, 401, `${endpoint} harus 401`);
    assert.equal(body.success, false);
    assert.equal(typeof body.message, 'string');
  }

  for (const page of ['/pages/dashboard.html', '/pages/kasir.html']) {
    const response = await getWithCookie(baseUrl, page, { redirect: 'manual' });

    assert.equal(response.status, 302, `${page} harus mengalihkan`);
    assert.equal(response.headers.get('location'), '/?perlu=masuk');
  }
});

test('login menolak input kosong, kredensial salah, dan akun nonaktif', async () => {
  let response = await postJson(baseUrl, '/api/auth/login', {});
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    success: false,
    message: 'Username dan password wajib diisi.',
  });

  response = await postJson(baseUrl, '/api/auth/login', {
    username: fixtures.admin.username,
    password: 'password-yang-salah',
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    success: false,
    message: 'Username atau password salah.',
  });
  assert.equal(response.headers.get('set-cookie'), null);

  response = await postJson(baseUrl, '/api/auth/login', {
    username: 'pengguna_tidak_ada',
    password: 'apa-saja',
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    success: false,
    message: 'Username atau password salah.',
  });

  response = await postJson(baseUrl, '/api/auth/login', {
    username: fixtures.nonaktif.username,
    password: fixtures.nonaktif.password,
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {
    success: false,
    message: 'Akun Anda tidak aktif. Hubungi admin toko.',
  });
  assert.equal(response.headers.get('set-cookie'), null);
});

test('admin dapat login, mengakses halaman admin, dan melihat daftar pengguna', async () => {
  const loginResponse = await postJson(baseUrl, '/api/auth/login', {
    username: fixtures.admin.username,
    password: fixtures.admin.password,
  });
  const setCookie = loginResponse.headers.get('set-cookie');
  const body = await loginResponse.json();

  assert.equal(loginResponse.status, 200);
  assert.ok(setCookie);
  assert.match(setCookie, /^kasirku\.sid=/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  assert.match(setCookie, /Path=\//i);
  assert.deepEqual(body, {
    success: true,
    data: {
      user: {
        id: fixtures.admin.id,
        name: fixtures.admin.name,
        username: fixtures.admin.username,
        role: 'admin',
      },
    },
  });
  assert.doesNotMatch(JSON.stringify(body), /password/i);

  const cookie = cookieFrom(loginResponse);
  assert.ok(cookie);

  const meResponse = await getWithCookie(baseUrl, '/api/auth/me', { cookie });
  assert.equal(meResponse.status, 200);
  assert.deepEqual(await meResponse.json(), body);

  const rootResponse = await getWithCookie(baseUrl, '/', {
    cookie,
    redirect: 'manual',
  });
  assert.equal(rootResponse.status, 302);
  assert.equal(rootResponse.headers.get('location'), '/pages/dashboard.html');

  const dashboardResponse = await getWithCookie(
    baseUrl,
    '/pages/dashboard.html',
    { cookie }
  );
  const dashboardHtml = await dashboardResponse.text();
  assert.equal(dashboardResponse.status, 200);
  assert.match(dashboardResponse.headers.get('content-type'), /text\/html/);
  assert.match(dashboardHtml, /data-page="dashboard"/);
  assert.match(dashboardHtml, /Selamat datang di KasirKu/);

  const kasirPageResponse = await getWithCookie(baseUrl, '/pages/kasir.html', {
    cookie,
  });
  assert.equal(kasirPageResponse.status, 200);

  const usersResponse = await getWithCookie(baseUrl, '/api/users', { cookie });
  const usersBody = await usersResponse.json();
  assert.equal(usersResponse.status, 200);
  assert.equal(usersBody.success, true);
  assert.ok(Array.isArray(usersBody.data));

  for (const user of usersBody.data) {
    assert.equal('password_hash' in user, false);
    assert.equal(typeof user.is_active, 'boolean');
  }

  const adminRow = usersBody.data.find(
    (user) => user.id === fixtures.admin.id
  );
  const kasirRow = usersBody.data.find(
    (user) => user.id === fixtures.kasir.id
  );
  const nonaktifRow = usersBody.data.find(
    (user) => user.id === fixtures.nonaktif.id
  );

  assert.equal(adminRow.role, 'admin');
  assert.equal(kasirRow.role, 'cashier');
  assert.equal(nonaktifRow.is_active, false);
});

test('kasir dapat login tetapi ditolak di endpoint dan halaman admin', async () => {
  const loginResponse = await postJson(baseUrl, '/api/auth/login', {
    username: fixtures.kasir.username,
    password: fixtures.kasir.password,
  });
  const body = await loginResponse.json();
  const cookie = cookieFrom(loginResponse);

  assert.equal(loginResponse.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.user.role, 'cashier');
  assert.ok(cookie);
  fixtures.kasir.cookie = cookie;

  const rootResponse = await getWithCookie(baseUrl, '/', {
    cookie,
    redirect: 'manual',
  });
  assert.equal(rootResponse.status, 302);
  assert.equal(rootResponse.headers.get('location'), '/pages/kasir.html');

  const kasirPageResponse = await getWithCookie(baseUrl, '/pages/kasir.html', {
    cookie,
  });
  const kasirHtml = await kasirPageResponse.text();
  assert.equal(kasirPageResponse.status, 200);
  assert.match(kasirHtml, /data-page="kasir"/);
  assert.match(kasirHtml, /id="pembaca-barcode"/);
  assert.match(kasirHtml, /data-manual-input/);
  assert.match(kasirHtml, /src="\/vendor\/html5-qrcode\.min\.js"/);

  const usersResponse = await getWithCookie(baseUrl, '/api/users', { cookie });
  assert.equal(usersResponse.status, 403);
  assert.deepEqual(await usersResponse.json(), {
    success: false,
    message: 'Anda tidak memiliki akses ke fitur ini.',
  });

  const dashboardResponse = await getWithCookie(
    baseUrl,
    '/pages/dashboard.html',
    { cookie }
  );
  const dashboardHtml = await dashboardResponse.text();
  assert.equal(dashboardResponse.status, 403);
  assert.match(dashboardResponse.headers.get('content-type'), /text\/html/);
  assert.match(dashboardHtml, /Akses ditolak/);
  assert.match(dashboardHtml, /href="\/pages\/kasir\.html"/);
});

test('logout menghapus sesi dan cookie', async () => {
  const cookie = fixtures.kasir.cookie;
  assert.ok(cookie);

  const response = await postJson(
    baseUrl,
    '/api/auth/logout',
    {},
    cookie
  );
  const clearedCookie = response.headers.get('set-cookie') || '';

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    success: true,
    data: { message: 'Berhasil keluar.' },
  });
  assert.match(clearedCookie, /^kasirku\.sid=;/);
  assert.match(clearedCookie, /Expires=Thu, 01 Jan 1970/i);
  assert.match(clearedCookie, /HttpOnly/i);
  assert.match(clearedCookie, /SameSite=Lax/i);

  const meResponse = await getWithCookie(baseUrl, '/api/auth/me', { cookie });
  assert.equal(meResponse.status, 401);
});

test('konfigurasi cookie memakai Secure saat mode aman atau produksi aktif', () => {
  const previousSecure = process.env.COOKIE_SECURE;
  const previousNodeEnv = process.env.NODE_ENV;

  try {
    process.env.COOKIE_SECURE = 'true';
    process.env.NODE_ENV = 'development';
    assert.equal(getCookieOptions().secure, true);
    assert.equal(getCookieOptions().httpOnly, true);
    assert.equal(getCookieOptions().sameSite, 'lax');
    assert.equal(getSessionOptions().cookie.secure, true);

    process.env.COOKIE_SECURE = 'false';
    process.env.NODE_ENV = 'production';
    assert.equal(getCookieOptions().secure, true);

    process.env.NODE_ENV = 'development';
    assert.equal(getCookieOptions().secure, false);
  } finally {
    if (previousSecure === undefined) {
      delete process.env.COOKIE_SECURE;
    } else {
      process.env.COOKIE_SECURE = previousSecure;
    }
    if (previousNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previousNodeEnv;
    }
  }
});

test('percobaan login berulang dibatasi dengan 429', async () => {
  const limitServer = await listen(createApp());
  const limitBase = `http://127.0.0.1:${limitServer.address().port}`;

  try {
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const response = await postJson(limitBase, '/api/auth/login', {
        username: `tidak_ada_${attempt}`,
        password: 'salah',
      });
      assert.equal(response.status, 401, `percobaan ke-${attempt} harus 401`);
    }

    const blocked = await postJson(limitBase, '/api/auth/login', {
      username: 'tidak_ada_lagi',
      password: 'salah',
    });

    assert.equal(blocked.status, 429);
    assert.deepEqual(await blocked.json(), {
      success: false,
      message:
        'Terlalu banyak percobaan login. Silakan coba lagi dalam 15 menit.',
    });
  } finally {
    await closeServer(limitServer);
  }
});
