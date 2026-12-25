import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import pool from '../server/config/db.js';

let server;
let baseUrl;

before(async () => {
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

test('GET / menyajikan halaman utama berbahasa Indonesia', async () => {
  const response = await fetch(`${baseUrl}/`);
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.match(html, /KasirKu/);
  assert.match(html, /Persiapan aplikasi selesai/);
});

test('GET /api/health melaporkan koneksi MySQL aktif', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body, {
    success: true,
    data: { status: 'ok', database: 'terhubung' },
  });
});

test('GET /api/tidak-ada mengembalikan 404 berformat JSON', async () => {
  const response = await fetch(`${baseUrl}/api/tidak-ada`);
  const body = await response.json();

  assert.equal(response.status, 404);
  assert.deepEqual(body, {
    success: false,
    message: 'Endpoint tidak ditemukan.',
  });
});

test('POST /api/health dengan JSON rusak mengembalikan 400', async () => {
  const response = await fetch(`${baseUrl}/api/health`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bukan-json',
  });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.deepEqual(body, {
    success: false,
    message: 'Format permintaan tidak valid.',
  });
});
