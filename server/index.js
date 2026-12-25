import 'dotenv/config';
import https from 'node:https';
import { createApp } from './app.js';
import pool, { getDatabaseInfo } from './config/db.js';
import { getHttpsConfig } from './config/https.js';

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';

async function start() {
  let httpsConfig;
  try {
    httpsConfig = getHttpsConfig(process.env);
  } catch (error) {
    console.error('[https] Gagal memuat konfigurasi HTTPS:', error.message);
    process.exit(1);
  }

  try {
    const info = await getDatabaseInfo();
    const databaseLabel = info.db ? `, database: ${info.db}` : '';
    console.log(`[db] Terhubung ke MySQL ${info.version}${databaseLabel}`);
  } catch (error) {
    console.error('[db] Gagal terhubung ke MySQL:', error.message);
    await pool.end().catch(() => {});
    process.exit(1);
  }

  let app;
  try {
    app = createApp();
  } catch (error) {
    console.error('[konfigurasi] Gagal memulai aplikasi:', error.message);
    await pool.end().catch(() => {});
    process.exit(1);
  }

  let server;
  if (httpsConfig) {
    try {
      server = https.createServer(
        { key: httpsConfig.key, cert: httpsConfig.cert },
        app
      );
    } catch (error) {
      console.error('[https] Gagal membuat server HTTPS:', error.message);
      await pool.end().catch(() => {});
      process.exit(1);
    }

    server.listen(port, host, () => {
      console.log(`KasirKu berjalan di https://localhost:${port}`);
      if (process.env.COOKIE_SECURE !== 'true') {
        console.warn(
          '[https] COOKIE_SECURE belum true. Set COOKIE_SECURE=true di .env agar cookie sesi hanya dikirim lewat HTTPS.'
        );
      }
    });
  } else {
    server = app.listen(port, host, () => {
      console.log(`KasirKu berjalan di http://localhost:${port}`);
    });
  }

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} diterima, menutup server...`);
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
