# KasirKu

Aplikasi kasir berbasis web dengan scan barcode. Proyek dibangun bertahap
sesuai PRD; status saat ini adalah **Fase 0 — Persiapan**.

## Prasyarat

- Node.js 20 atau lebih baru
- MySQL (melalui Laragon) berjalan di port `3306`
- Git

## Menjalankan proyek

```bash
npm install
```

Salin `.env.example` menjadi `.env`, lalu sesuaikan kredensial MySQL lokal.
Jangan pernah meng-commit file `.env`.

```bash
npm start
```

- Halaman utama: <http://localhost:3000>
- Pemeriksaan server dan basis data: <http://localhost:3000/api/health>

Pada Fase 0, `DB_NAME` sengaja dikosongkan karena database `kasir_db` baru
dibuat pada Fase 1. Server tetap terhubung ke instance MySQL untuk pemeriksaan
koneksi.

## Pengujian

Pastikan MySQL berjalan, lalu jalankan:

```bash
npm test
```

## Status fase

- [x] Fase 0 — Persiapan: Git, struktur folder, server Express, koneksi MySQL
- [ ] Fase 1 — Database: `schema.sql`, `seed.sql`
- [ ] Fase 2 — Autentikasi
- [ ] Fase 3 — Produk dan kategori
- [ ] Fase 4 — Scan barcode dan input manual
- [ ] Fase 5 — Transaksi dan struk
- [ ] Fase 6 — Riwayat dan void
- [ ] Fase 7 — Laporan dan dashboard
- [ ] Fase 8 — Penyempurnaan antarmuka
- [ ] Fase 9 — Pengujian menyeluruh dan serah terima
