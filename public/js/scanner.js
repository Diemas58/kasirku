export const SAME_BARCODE_COOLDOWN_MS = 1500;
export const BARCODE_FORMAT_NAMES = Object.freeze([
  'EAN_13',
  'EAN_8',
  'UPC_A',
  'CODE_128',
]);
export const MAX_BARCODE_LENGTH = 64;
export const BEEP_FREQUENCY_HZ = 880;

export class ScannerError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ScannerError';
    this.code = code;
  }
}

/**
 * Kandidat barcode yang akan dicari ke server. Barcode UPC-A (12 digit)
 * dapat terbaca sebagai EAN-13 berawalan nol, dan sebaliknya.
 */
export function barcodeCandidates(rawBarcode) {
  if (typeof rawBarcode !== 'string') return [];
  const code = rawBarcode.trim();
  if (!code || code.length > MAX_BARCODE_LENGTH) return [];
  if (/[\u0000-\u001f\u007f]/.test(code)) return [];

  const candidates = [code];
  if (/^\d{12}$/.test(code)) {
    candidates.push(`0${code}`);
  } else if (/^0\d{12}$/.test(code)) {
    candidates.push(code.slice(1));
  }
  return candidates;
}

/**
 * Menolak pembacaan barcode yang sama dalam rentang cooldown, sementara
 * barcode berbeda tetap langsung diproses.
 */
export function createScanCooldown(cooldownMs = SAME_BARCODE_COOLDOWN_MS) {
  const lastAccepted = new Map();

  return {
    accept(rawCode, now = Date.now()) {
      const code = typeof rawCode === 'string' ? rawCode.trim() : '';
      if (!code) return false;

      const previous = lastAccepted.get(code);
      if (previous !== undefined && now - previous < cooldownMs) {
        return false;
      }

      lastAccepted.set(code, now);
      return true;
    },
    reset() {
      lastAccepted.clear();
    },
  };
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export class BarcodeScanner {
  constructor({ elementId, onScan }) {
    this.elementId = elementId;
    this.onScan = onScan;
    this.cooldown = createScanCooldown();
    this.instance = null;
    this.scanning = false;
    this.starting = false;
  }

  static getSupportedFormatValues() {
    const formatsEnum = globalThis.Html5QrcodeSupportedFormats;
    if (!formatsEnum) return [];
    return BARCODE_FORMAT_NAMES.map((name) => formatsEnum[name]).filter(
      (value) => value !== undefined
    );
  }

  handleDecodedText(decodedText) {
    const code = typeof decodedText === 'string' ? decodedText.trim() : '';
    if (!code) return;
    if (!this.cooldown.accept(code, Date.now())) return;
    if (typeof this.onScan === 'function') {
      this.onScan(code);
    }
  }

  async start() {
    if (this.scanning) return;
    if (this.starting) {
      throw new ScannerError('busy', 'Kamera sedang dinyalakan.');
    }

    if (globalThis.isSecureContext === false) {
      throw new ScannerError(
        'insecure',
        'Camera access is only supported in secure context like https or localhost.'
      );
    }

    const Html5QrcodeCtor = globalThis.Html5Qrcode;
    const hasMediaDevices = Boolean(
      globalThis.navigator?.mediaDevices?.getUserMedia
    );
    if (typeof Html5QrcodeCtor !== 'function' || !hasMediaDevices) {
      throw new ScannerError(
        'unsupported',
        'The device does not support navigator.mediaDevices'
      );
    }

    const formats = BarcodeScanner.getSupportedFormatValues();
    const instance = new Html5QrcodeCtor(this.elementId, {
      verbose: false,
      ...(formats.length > 0 ? { formatsToSupport: formats } : {}),
    });

    this.instance = instance;
    this.starting = true;
    this.cooldown.reset();

    try {
      await instance.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          disableFlip: false,
          // Area pindai selebar mungkin agar barcode 1D panjang tetap masuk.
          qrbox: (viewfinderWidth, viewfinderHeight) => ({
            width: clamp(Math.floor(viewfinderWidth * 0.92), 60, viewfinderWidth),
            height: clamp(
              Math.floor(viewfinderHeight * 0.75),
              60,
              viewfinderHeight
            ),
          }),
        },
        (decodedText) => this.handleDecodedText(decodedText),
        () => {
          // Kegagalan membaca per frame adalah hal biasa; abaikan.
        }
      );
      this.scanning = true;
    } catch (error) {
      this.scanning = false;
      this.instance = null;
      try {
        instance.clear();
      } catch {
        // Elemen sudah dibersihkan oleh library.
      }
      throw error;
    } finally {
      this.starting = false;
    }
  }

  async stop() {
    const instance = this.instance;
    this.instance = null;
    this.scanning = false;

    if (!instance) return;
    try {
      await instance.stop();
    } catch {
      // Kamera mungkin sudah berhenti lebih dulu.
    }
    try {
      instance.clear();
    } catch {
      // Elemen sudah bersih.
    }
  }
}

export class BeepPlayer {
  constructor({
    audioContextFactory = () => {
      const AudioContextCtor =
        globalThis.AudioContext || globalThis.webkitAudioContext;
      return typeof AudioContextCtor === 'function'
        ? new AudioContextCtor()
        : null;
    },
  } = {}) {
    this.audioContextFactory = audioContextFactory;
    this.context = null;
  }

  unlock() {
    try {
      if (!this.context) {
        this.context = this.audioContextFactory();
      }
      if (this.context?.state === 'suspended') {
        const resumed = this.context.resume();
        resumed?.catch?.(() => {});
      }
      return this.context;
    } catch {
      this.context = null;
      return null;
    }
  }

  play({ frequency = BEEP_FREQUENCY_HZ, duration = 0.12, volume = 0.18 } = {}) {
    const context = this.unlock();
    if (!context || typeof context.createOscillator !== 'function') {
      return false;
    }

    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const now = context.currentTime;

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now);
      oscillator.stop(now + duration + 0.02);
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Menerjemahkan error kamera/library menjadi pesan dan langkah berbahasa
 * Indonesia yang bisa ditampilkan di antarmuka.
 */
export function describeCameraError(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  const name = typeof error?.name === 'string' ? error.name : '';
  const message =
    typeof error === 'string'
      ? error
      : typeof error?.message === 'string'
        ? error.message
        : String(error ?? '');
  const combined = `${code} ${name} ${message}`;

  if (
    code === 'insecure' ||
    /insecure|secure context|https or localhost/i.test(combined)
  ) {
    return {
      code: 'insecure',
      title: 'Kamera memerlukan HTTPS',
      message:
        'Browser hanya mengizinkan kamera di alamat HTTPS atau localhost. Buka halaman ini lewat alamat https:// di HP untuk memakai kamera.',
      steps: [
        'Jalankan server dengan HTTPS_ENABLED=true dan sertifikat lokal yang sudah dipercaya di HP (lihat README).',
        'Buka alamat https://<IP-laptop>:3000 dari HP, bukan http://.',
        'Anda tetap dapat memakai input manual di bawah untuk mencari produk.',
      ],
    };
  }

  if (
    code === 'permission' ||
    /NotAllowedError|PermissionDenied|Permission denied|Permission dismissed|NotAllowed/i.test(
      combined
    )
  ) {
    return {
      code: 'permission',
      title: 'Izin kamera ditolak',
      message:
        'Akses kamera diblokir untuk situs ini. Izinkan kamera, lalu tekan Mulai scan kembali.',
      steps: [
        'Di Chrome Android: ketuk ikon setelan di kiri alamat situs, buka Izin, lalu aktifkan Kamera.',
        'Di Safari iPhone: ketuk tombol aA di bilah alamat, pilih Pengaturan situs web, lalu atur Kamera ke Izinkan.',
        'Muat ulang halaman setelah mengizinkan, atau gunakan input manual di bawah.',
      ],
    };
  }

  if (
    code === 'not-found' ||
    /NotFoundError|DevicesNotFound|no camera|Requested device not found|not found/i.test(
      combined
    )
  ) {
    return {
      code: 'not-found',
      title: 'Kamera tidak ditemukan',
      message:
        'Perangkat ini tidak memiliki kamera yang dapat dipakai atau kamera tidak terdeteksi.',
      steps: [
        'Pastikan kamera tidak sedang dipakai aplikasi lain dan diizinkan di pengaturan perangkat.',
        'Gunakan input manual di bawah untuk mencari produk.',
      ],
    };
  }

  if (
    code === 'busy' ||
    /NotReadableError|TrackStart|Could not start video source|could not start video|in use|busy/i.test(
      combined
    )
  ) {
    return {
      code: 'busy',
      title: 'Kamera sedang dipakai',
      message:
        'Kamera tidak dapat dimulai karena sedang digunakan aplikasi atau tab lain.',
      steps: [
        'Tutup aplikasi atau tab lain yang memakai kamera, lalu tekan Mulai scan kembali.',
        'Gunakan input manual di bawah bila kamera tetap tidak tersedia.',
      ],
    };
  }

  if (
    code === 'unsupported' ||
    /not supported|navigator\.mediaDevices|camera streaming/i.test(combined)
  ) {
    return {
      code: 'unsupported',
      title: 'Browser tidak mendukung kamera',
      message:
        'Browser ini tidak menyediakan akses kamera untuk pemindaian barcode. Gunakan browser terbaru atau input manual.',
      steps: [
        'Buka aplikasi di Chrome Android atau Safari iOS versi terbaru.',
        'Gunakan input manual di bawah untuk mencari produk.',
      ],
    };
  }

  return {
    code: 'unknown',
    title: 'Kamera gagal dimulai',
    message:
      'Terjadi kesalahan saat menyalakan kamera. Pastikan izin kamera diberikan, lalu coba lagi.',
    steps: [
      'Periksa izin kamera browser untuk situs ini.',
      'Gunakan input manual di bawah bila masalah berlanjut.',
    ],
  };
}
