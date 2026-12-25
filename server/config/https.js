import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '../..');

export const DEFAULT_HTTPS_KEY_PATH = path.join(
  projectRoot,
  'certs',
  'server-key.pem'
);
export const DEFAULT_HTTPS_CERT_PATH = path.join(
  projectRoot,
  'certs',
  'server-cert.pem'
);

function resolveFromProject(value, fallback) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return fallback;
  return path.isAbsolute(trimmed) ? trimmed : path.resolve(projectRoot, trimmed);
}

export function isHttpsEnabled(env = process.env) {
  return env.HTTPS_ENABLED === 'true';
}

export function getHttpsConfig(env = process.env) {
  if (!isHttpsEnabled(env)) {
    return null;
  }

  const keyPath = resolveFromProject(env.HTTPS_KEY, DEFAULT_HTTPS_KEY_PATH);
  const certPath = resolveFromProject(env.HTTPS_CERT, DEFAULT_HTTPS_CERT_PATH);

  const readPem = (filePath, label, envName) => {
    let contents;
    try {
      contents = readFileSync(filePath, 'utf8');
    } catch {
      throw new Error(
        `Berkas ${label} HTTPS (${envName}) tidak ditemukan atau tidak dapat dibaca di ${filePath}. ` +
          'Siapkan sertifikat lokal terlebih dahulu; lihat bagian HTTPS di README.'
      );
    }

    if (!contents.trim()) {
      throw new Error(
        `Berkas ${label} HTTPS (${envName}) kosong di ${filePath}. ` +
          'Buat ulang sertifikat lokal; lihat bagian HTTPS di README.'
      );
    }

    return contents;
  };

  return {
    key: readPem(keyPath, 'kunci', 'HTTPS_KEY'),
    cert: readPem(certPath, 'sertifikat', 'HTTPS_CERT'),
    keyPath,
    certPath,
  };
}
