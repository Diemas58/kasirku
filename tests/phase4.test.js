import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import {
  DEFAULT_HTTPS_CERT_PATH,
  DEFAULT_HTTPS_KEY_PATH,
  getHttpsConfig,
  isHttpsEnabled,
} from '../server/config/https.js';
import {
  BARCODE_FORMAT_NAMES,
  BarcodeScanner,
  BeepPlayer,
  BEEP_FREQUENCY_HZ,
  MAX_BARCODE_LENGTH,
  SAME_BARCODE_COOLDOWN_MS,
  ScannerError,
  barcodeCandidates,
  createScanCooldown,
  describeCameraError,
} from '../public/js/scanner.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

let server;
let baseUrl;
let tempDir;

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

async function get(pathname) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    redirect: 'manual',
    headers: { Accept: 'text/html,application/javascript,*/*' },
  });
  const text = await response.text();
  return { response, text };
}

async function withGlobals(overrides, fn) {
  const saved = new Map();
  for (const [key, value] of Object.entries(overrides)) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
      enumerable: true,
    });
  }

  try {
    return await fn();
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) {
        Object.defineProperty(globalThis, key, descriptor);
      } else {
        delete globalThis[key];
      }
    }
  }
}

before(async () => {
  server = await listen(createApp());
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  tempDir = mkdtempSync(path.join(os.tmpdir(), 'kasirku-https-'));
});

after(async () => {
  if (server) {
    await closeServer(server);
  }
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('berkas halaman kasir, modul scanner, dan library lokal tersaji tanpa sesi', async () => {
  const page = await get('/pages/kasir.html');
  assert.equal(page.response.status, 302);
  assert.equal(page.response.headers.get('location'), '/?perlu=masuk');

  const scanner = await get('/js/scanner.js');
  assert.equal(scanner.response.status, 200);
  assert.match(
    scanner.response.headers.get('content-type') || '',
    /javascript/
  );
  assert.match(scanner.text, /export class BarcodeScanner/);
  assert.match(scanner.text, /SAME_BARCODE_COOLDOWN_MS = 1500/);

  const kasir = await get('/js/kasir.js');
  assert.equal(kasir.response.status, 200);
  assert.match(kasir.text, /\/api\/products\/barcode\//);
  assert.match(kasir.text, /\/api\/products\?q=/);
  assert.match(kasir.text, /describeCameraError/);
  assert.doesNotMatch(kasir.text, /cost_price/);

  const vendor = await get('/vendor/html5-qrcode.min.js');
  assert.equal(vendor.response.status, 200);
  assert.ok(vendor.text.length > 300000);
  assert.match(vendor.text, /Html5QrcodeSupportedFormats/);
  assert.doesNotMatch(
    vendor.text,
    /unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|googleapis\.com/
  );

  const license = await get('/vendor/html5-qrcode.LICENSE.txt');
  assert.equal(license.response.status, 200);
  assert.match(license.text, /Apache License/);

  const root = await get('/');
  assert.equal(root.response.status, 200);
  assert.equal(root.response.headers.get('strict-transport-security'), null);
});

test('halaman kasir dan skrip produk memuat elemen Fase 4 yang diperlukan', () => {
  const html = readFileSync(
    path.join(projectRoot, 'public/pages/kasir.html'),
    'utf8'
  );
  assert.match(html, /id="pesan-halaman"/);
  assert.match(html, /data-start-scan/);
  assert.match(html, /data-stop-scan/);
  assert.match(html, /data-manual-input/);
  assert.match(html, /data-result-found/);
  assert.match(html, /src="\/vendor\/html5-qrcode\.min\.js"/);
  assert.match(html, /type="module" src="\/js\/kasir\.js"/);
  assert.doesNotMatch(html, /cost_price/);
  assert.doesNotMatch(
    html,
    /<(?:script|link)\b[^>]*(?:src|href)="(?:https?:)?\/\//i
  );

  const products = readFileSync(
    path.join(projectRoot, 'public/js/products.js'),
    'utf8'
  );
  assert.match(products, /new URLSearchParams\(window\.location\.search\)/);
  assert.match(products, /params\.get\('barcode'\)/);
  assert.match(products, /params\.get\('q'\)/);
  assert.match(products, /productBarcode\.value = barcode/);
  assert.match(products, /applyQueryPrefill/);
});

test('barcodeCandidates menangani UPC-A/EAN-13, spasi, dan input tidak valid', () => {
  assert.deepEqual(barcodeCandidates('8990000000013'), ['8990000000013']);
  assert.deepEqual(barcodeCandidates(' 8990000000013 '), ['8990000000013']);
  assert.deepEqual(barcodeCandidates('012345678905'), [
    '012345678905',
    '0012345678905',
  ]);
  assert.deepEqual(barcodeCandidates('0012345678905'), [
    '0012345678905',
    '012345678905',
  ]);
  assert.deepEqual(barcodeCandidates('KODE-128'), ['KODE-128']);

  assert.deepEqual(barcodeCandidates(''), []);
  assert.deepEqual(barcodeCandidates('   '), []);
  assert.deepEqual(barcodeCandidates(null), []);
  assert.deepEqual(barcodeCandidates(123), []);
  assert.deepEqual(barcodeCandidates('a'.repeat(MAX_BARCODE_LENGTH + 1)), []);
  assert.deepEqual(barcodeCandidates('899\u0000'), []);
  assert.deepEqual(barcodeCandidates('899\n001'), []);
});

test('cooldown mengabaikan barcode sama selama 1,5 detik tetapi meloloskan kode lain', () => {
  assert.equal(SAME_BARCODE_COOLDOWN_MS, 1500);

  const cooldown = createScanCooldown();
  assert.equal(cooldown.accept('8990000000013', 1000), true);
  assert.equal(cooldown.accept('8990000000013', 1200), false);
  assert.equal(cooldown.accept(' 8990000000013 ', 2499), false);
  assert.equal(cooldown.accept('8990000000020', 1300), true);
  assert.equal(cooldown.accept('8990000000013', 2500), true);
  assert.equal(cooldown.accept('   ', 2500), false);

  cooldown.reset();
  assert.equal(cooldown.accept('8990000000013', 2501), true);
});

test('describeCameraError memetakan error kamera ke pesan dan langkah Indonesia', () => {
  const cases = [
    [
      new ScannerError('insecure', 'Camera access requires HTTPS'),
      'insecure',
      /HTTPS/,
    ],
    [
      Object.assign(new Error('Permission denied'), {
        name: 'NotAllowedError',
      }),
      'permission',
      /Izin kamera ditolak/,
    ],
    [
      'Error getting userMedia, error = NotFoundError: Requested device not found',
      'not-found',
      /Kamera tidak ditemukan/,
    ],
    [
      Object.assign(new Error('Could not start video source'), {
        name: 'NotReadableError',
      }),
      'busy',
      /Kamera sedang dipakai/,
    ],
    [
      'The device does not support navigator.mediaDevices',
      'unsupported',
      /Browser tidak mendukung kamera/,
    ],
    [new Error('Sesuatu yang tak terduga'), 'unknown', /Kamera gagal dimulai/],
  ];

  for (const [error, expectedCode, titlePattern] of cases) {
    const info = describeCameraError(error);
    assert.equal(info.code, expectedCode);
    assert.match(info.title, titlePattern);
    assert.ok(info.message.length > 10, 'pesan harus deskriptif');
    assert.ok(Array.isArray(info.steps));
    assert.ok(info.steps.length >= 1, 'harus ada langkah perbaikan');
    assert.ok(
      info.steps.some((step) => /manual/i.test(step)),
      `langkah ${expectedCode} harus menawarkan input manual`
    );
  }

  assert.match(describeCameraError(new ScannerError('permission', '')).title, /Izin kamera ditolak/);
  const permissionSteps = describeCameraError({
    name: 'NotAllowedError',
  }).steps.join(' ');
  assert.match(permissionSteps, /Chrome/);
  assert.match(permissionSteps, /Safari/);
});

test('BarcodeScanner mengabaikan bacaan ganda dan meneruskan bacaan berbeda', () => {
  const received = [];
  const scanner = new BarcodeScanner({
    elementId: 'pembaca-barcode',
    onScan: (code) => received.push(code),
  });

  scanner.handleDecodedText('8990000000013');
  scanner.handleDecodedText('8990000000013');
  scanner.handleDecodedText('8990000000020');
  scanner.handleDecodedText('');
  assert.deepEqual(received, ['8990000000013', '8990000000020']);

  scanner.cooldown.reset();
  scanner.handleDecodedText('8990000000013');
  assert.deepEqual(received, [
    '8990000000013',
    '8990000000020',
    '8990000000013',
  ]);
});

test('BarcodeScanner.start menolak konteks tidak aman dan browser tanpa dukungan kamera', async () => {
  const scanner = new BarcodeScanner({
    elementId: 'pembaca-barcode',
    onScan: () => {},
  });

  await withGlobals({ isSecureContext: false }, async () => {
    await assert.rejects(
      scanner.start(),
      (error) => error instanceof ScannerError && error.code === 'insecure'
    );
  });

  await withGlobals(
    { isSecureContext: true, Html5Qrcode: undefined },
    async () => {
      await assert.rejects(
        scanner.start(),
        (error) => error instanceof ScannerError && error.code === 'unsupported'
      );
    }
  );
});

test('BarcodeScanner.start memakai kamera belakang, format yang didukung, dan qrbox lebar', async () => {
  class FakeHtml5Qrcode {
    static last = null;

    constructor(elementId, config) {
      this.elementId = elementId;
      this.config = config;
      this.startArgs = null;
      this.stopped = false;
      this.cleared = false;
      FakeHtml5Qrcode.last = this;
    }

    async start(camera, scanConfig, onSuccess, onError) {
      this.startArgs = { camera, scanConfig, onSuccess, onError };
    }

    async stop() {
      this.stopped = true;
    }

    clear() {
      this.cleared = true;
    }
  }

  const formats = {
    EAN_13: 10,
    EAN_8: 9,
    UPC_A: 12,
    CODE_128: 8,
    QR_CODE: 0,
  };
  const received = [];
  const scanner = new BarcodeScanner({
    elementId: 'pembaca-barcode',
    onScan: (code) => received.push(code),
  });

  await withGlobals(
    {
      isSecureContext: true,
      Html5Qrcode: FakeHtml5Qrcode,
      Html5QrcodeSupportedFormats: formats,
      navigator: {
        mediaDevices: {
          getUserMedia: async () => null,
        },
      },
    },
    async () => {
      await scanner.start();
      assert.equal(scanner.scanning, true);

      const fake = FakeHtml5Qrcode.last;
      assert.equal(fake.elementId, 'pembaca-barcode');
      assert.deepEqual(
        fake.config.formatsToSupport,
        BARCODE_FORMAT_NAMES.map((name) => formats[name])
      );
      assert.deepEqual(fake.startArgs.camera, { facingMode: 'environment' });

      const box = fake.startArgs.scanConfig.qrbox(400, 300);
      assert.equal(box.width, Math.floor(400 * 0.92));
      assert.equal(box.height, Math.floor(300 * 0.75));
      const smallBox = fake.startArgs.scanConfig.qrbox(100, 100);
      assert.ok(smallBox.width <= 100 && smallBox.height <= 100);

      fake.startArgs.onSuccess('8990000000013');
      fake.startArgs.onSuccess('8990000000013');
      fake.startArgs.onSuccess('8990000000020');
      assert.deepEqual(received, ['8990000000013', '8990000000020']);

      await scanner.stop();
      assert.equal(scanner.scanning, false);
      assert.equal(fake.stopped, true);
      assert.equal(fake.cleared, true);
    }
  );
});

test('BarcodeScanner.start membersihkan state bila kamera ditolak', async () => {
  class FailingHtml5Qrcode {
    static last = null;

    constructor() {
      this.cleared = false;
      FailingHtml5Qrcode.last = this;
    }

    async start() {
      throw Object.assign(new Error('Permission denied'), {
        name: 'NotAllowedError',
      });
    }

    async stop() {}

    clear() {
      this.cleared = true;
    }
  }

  const scanner = new BarcodeScanner({
    elementId: 'pembaca-barcode',
    onScan: () => {},
  });

  await withGlobals(
    {
      isSecureContext: true,
      Html5Qrcode: FailingHtml5Qrcode,
      Html5QrcodeSupportedFormats: {
        EAN_13: 10,
        EAN_8: 9,
        UPC_A: 12,
        CODE_128: 8,
      },
      navigator: {
        mediaDevices: {
          getUserMedia: async () => null,
        },
      },
    },
    async () => {
      await assert.rejects(scanner.start(), (error) => {
        assert.equal(describeCameraError(error).code, 'permission');
        return true;
      });
      assert.equal(scanner.scanning, false);
      assert.equal(scanner.instance, null);
      assert.equal(FailingHtml5Qrcode.last.cleared, true);
    }
  );
});

test('BeepPlayer membunyikan nada 880 Hz sekali dan aman saat audio tidak tersedia', () => {
  const calls = {
    frequencies: [],
    started: [],
    stopped: [],
    connected: 0,
    resumed: 0,
  };

  const fakeContext = {
    state: 'suspended',
    currentTime: 0,
    destination: {},
    resume() {
      calls.resumed += 1;
      this.state = 'running';
      return Promise.resolve();
    },
    createOscillator() {
      return {
        type: 'sine',
        frequency: {
          setValueAtTime(value) {
            calls.frequencies.push(value);
          },
        },
        connect() {
          calls.connected += 1;
        },
        start(time) {
          calls.started.push(time);
        },
        stop(time) {
          calls.stopped.push(time);
        },
      };
    },
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {
          calls.connected += 1;
        },
      };
    },
  };

  const player = new BeepPlayer({ audioContextFactory: () => fakeContext });
  assert.equal(player.play(), true);
  assert.equal(calls.resumed, 1);
  assert.ok(calls.frequencies.includes(BEEP_FREQUENCY_HZ));
  assert.equal(calls.frequencies[0], 880);
  assert.equal(calls.started.length, 1);
  assert.equal(calls.stopped.length, 1);
  assert.equal(calls.connected, 2);

  const silentPlayer = new BeepPlayer({ audioContextFactory: () => null });
  assert.equal(silentPlayer.play(), false);

  const brokenPlayer = new BeepPlayer({
    audioContextFactory: () => {
      throw new Error('Audio tidak didukung');
    },
  });
  assert.equal(brokenPlayer.play(), false);
});

test('konfigurasi HTTPS membaca sertifikat lokal dan gagal cepat bila bermasalah', () => {
  assert.equal(getHttpsConfig({}), null);
  assert.equal(getHttpsConfig({ HTTPS_ENABLED: 'false' }), null);
  assert.equal(isHttpsEnabled({ HTTPS_ENABLED: 'true' }), true);
  assert.equal(isHttpsEnabled({ HTTPS_ENABLED: '1' }), false);
  assert.equal(
    DEFAULT_HTTPS_KEY_PATH,
    path.join(projectRoot, 'certs', 'server-key.pem')
  );
  assert.equal(
    DEFAULT_HTTPS_CERT_PATH,
    path.join(projectRoot, 'certs', 'server-cert.pem')
  );

  const keyPath = path.join(tempDir, 'key.pem');
  const certPath = path.join(tempDir, 'cert.pem');
  writeFileSync(keyPath, 'ISI-KUNCI-UJI\n', 'utf8');
  writeFileSync(certPath, 'ISI-SERTIFIKAT-UJI\n', 'utf8');

  const config = getHttpsConfig({
    HTTPS_ENABLED: 'true',
    HTTPS_KEY: keyPath,
    HTTPS_CERT: certPath,
  });
  assert.equal(config.key, 'ISI-KUNCI-UJI\n');
  assert.equal(config.cert, 'ISI-SERTIFIKAT-UJI\n');
  assert.equal(config.keyPath, keyPath);
  assert.equal(config.certPath, certPath);

  assert.throws(
    () =>
      getHttpsConfig({
        HTTPS_ENABLED: 'true',
        HTTPS_KEY: path.join(tempDir, 'tidak-ada-key.pem'),
        HTTPS_CERT: certPath,
      }),
    (error) => {
      assert.match(error.message, /HTTPS_KEY/);
      assert.match(error.message, /tidak ditemukan/);
      return true;
    }
  );

  const emptyKey = path.join(tempDir, 'kosong-key.pem');
  writeFileSync(emptyKey, '   \n', 'utf8');
  assert.throws(
    () =>
      getHttpsConfig({
        HTTPS_ENABLED: 'true',
        HTTPS_KEY: emptyKey,
        HTTPS_CERT: certPath,
      }),
    (error) => {
      assert.match(error.message, /HTTPS_KEY/);
      assert.match(error.message, /kosong/);
      return true;
    }
  );
});
