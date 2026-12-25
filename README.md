# KasirKu

Aplikasi kasir berbasis web dengan scan barcode. Proyek dibangun bertahap
sesuai PRD; status saat ini adalah **Fase 1 — Database**.

## Prasyarat

- Node.js 20 atau lebih baru
- MySQL (melalui Laragon) berjalan di port `3306`
- Git

## Menyiapkan database

Pastikan MySQL Laragon berjalan, lalu impor skema dan data awal dari folder
proyek. Contoh dengan PowerShell (sesuaikan lokasi `mysql.exe` bila berbeda):

```powershell
$mysql = 'C:\laragon\bin\mysql\mysql-5.7.33-winx64\bin\mysql.exe'
& $mysql -uroot --default-character-set=utf8mb4 -e "source database/schema.sql"
& $mysql -uroot --default-character-set=utf8mb4 -e "source database/seed.sql"
```

- `database/schema.sql` membuat database `kasir_db` dan 7 tabel sesuai PRD tanpa
  menghapus data yang sudah ada.
- `database/seed.sql` mengisi 2 pengguna (admin, kasir), 4 kategori, 10 produk,
  dan 1 pengaturan toko. Skrip ini aman diimpor ulang dan tidak menimpa data.
- Password awal tidak disimpan di repositori; `seed.sql` hanya memuat hash
  bcrypt-nya. Minta kredensial awal kepada pemilik toko.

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

## Pengujian

Pastikan MySQL berjalan, lalu jalankan:

```bash
npm test
```

## Status fase

- [x] Fase 0 — Persiapan: Git, struktur folder, server Express, koneksi MySQL
- [x] Fase 1 — Database: `schema.sql`, `seed.sql` (admin, kasir, 10 produk)
- [ ] Fase 2 — Autentikasi
- [ ] Fase 3 — Produk dan kategori
- [ ] Fase 4 — Scan barcode dan input manual
- [ ] Fase 5 — Transaksi dan struk
- [ ] Fase 6 — Riwayat dan void
- [ ] Fase 7 — Laporan dan dashboard
- [ ] Fase 8 — Penyempurnaan antarmuka
- [ ] Fase 9 — Pengujian menyeluruh dan serah terima
