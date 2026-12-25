import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { checkDatabaseConnection } from './config/db.js';
import { createSessionMiddleware } from './config/session.js';
import { loadUser, requirePageAuth } from './middleware/auth.js';
import { createAuthRouter } from './routes/auth.js';
import usersRouter from './routes/users.js';
import productsRouter from './routes/products.js';
import categoriesRouter from './routes/categories.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '../public');
const pagesDir = path.join(publicDir, 'pages');

const PAGE_ROLES = {
  'dashboard.html': ['admin'],
  'products.html': ['admin'],
  'kasir.html': ['admin', 'cashier'],
};

const HOME_BY_ROLE = {
  admin: '/pages/dashboard.html',
  cashier: '/pages/kasir.html',
};

function halamanAksesDitolak(homePath) {
  return `<!DOCTYPE html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Akses ditolak — KasirKu</title>
    <link rel="stylesheet" href="/css/tokens.css" />
    <link rel="stylesheet" href="/css/base.css" />
    <link rel="stylesheet" href="/css/pages.css" />
  </head>
  <body class="app-body">
    <main class="app-main">
      <section class="panel state" aria-labelledby="judul-ditolak">
        <p class="eyebrow">KasirKu</p>
        <h1 id="judul-ditolak">Akses ditolak</h1>
        <p>Halaman ini tidak tersedia untuk peran akun Anda.</p>
        <a class="btn btn--primary" href="${homePath}">Kembali ke halaman utama</a>
      </section>
    </main>
  </body>
</html>`;
}

function wantsJson(req) {
  return (
    req.path.startsWith('/api') ||
    Boolean(req.get('accept')?.includes('application/json'))
  );
}

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // HSTS hanya di produksi agar browser pengembang tidak mengunci localhost ke HTTPS.
  app.use(
    helmet({
      strictTransportSecurity:
        process.env.NODE_ENV === 'production' ? undefined : false,
    })
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false }));

  app.use('/css', express.static(path.join(publicDir, 'css')));
  app.use('/js', express.static(path.join(publicDir, 'js')));
  app.use('/vendor', express.static(path.join(publicDir, 'vendor')));

  app.use(createSessionMiddleware());
  app.use(loadUser);

  app.get('/', (req, res) => {
    if (req.user) {
      return res.redirect(HOME_BY_ROLE[req.user.role] || '/');
    }
    res.set('Cache-Control', 'no-store');
    return res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.get('/pages/:page', requirePageAuth, (req, res, next) => {
    const allowedRoles = PAGE_ROLES[req.params.page];
    if (!allowedRoles) {
      return next();
    }

    res.set('Cache-Control', 'no-store');

    if (!allowedRoles.includes(req.user.role)) {
      return res
        .status(403)
        .type('html')
        .send(halamanAksesDitolak(HOME_BY_ROLE[req.user.role] || '/'));
    }

    return res.sendFile(path.join(pagesDir, req.params.page));
  });

  app.get('/api/health', async (_req, res) => {
    try {
      const ok = await checkDatabaseConnection();
      if (!ok) {
        return res.status(503).json({
          success: false,
          message: 'Database tidak dapat dihubungi.',
        });
      }
      return res.json({
        success: true,
        data: { status: 'ok', database: 'terhubung' },
      });
    } catch (error) {
      console.error('[health] Pemeriksaan database gagal:', error.message);
      return res.status(503).json({
        success: false,
        message: 'Database tidak dapat dihubungi.',
      });
    }
  });

  app.use('/api/auth', createAuthRouter());
  app.use('/api/users', usersRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/categories', categoriesRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({
      success: false,
      message: 'Endpoint tidak ditemukan.',
    });
  });

  app.use((_req, res) => {
    res.status(404).type('text/plain').send('Halaman tidak ditemukan.');
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      return next(error);
    }
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({
        success: false,
        message: 'Format permintaan tidak valid.',
      });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({
        success: false,
        message: 'Ukuran permintaan terlalu besar.',
      });
    }

    console.error('[server] Kesalahan tidak tertangani:', error);

    if (wantsJson(req)) {
      return res.status(500).json({
        success: false,
        message: 'Terjadi kesalahan pada server.',
      });
    }

    return res
      .status(500)
      .type('text/plain')
      .send('Terjadi kesalahan pada server. Silakan coba lagi.');
  });

  return app;
}

export { publicDir };
