import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { checkDatabaseConnection } from './config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '../public');

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(express.static(publicDir, { index: 'index.html' }));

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

  app.use('/api', (_req, res) => {
    res.status(404).json({
      success: false,
      message: 'Endpoint tidak ditemukan.',
    });
  });

  app.use((_req, res) => {
    res.status(404).type('text/plain').send('Halaman tidak ditemukan.');
  });

  app.use((error, _req, res, next) => {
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
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.',
    });
  });

  return app;
}

export { publicDir };
