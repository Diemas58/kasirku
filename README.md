# KasirKu

Aplikasi kasir berbasis web dengan scan barcode. Proyek dibangun bertahap
sesuai PRD; status saat ini adalah **Fase 3 — Produk dan Kategori**.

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
`SESSION_SECRET` wajib diisi dengan string acak minimal 32 karakter; server
menolak start bila kosong. Contoh membuatnya:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Biarkan `COOKIE_SECURE=false` selama pengembangan lewat HTTP lokal. Ubah
menjadi `true` (atau jalankan dengan `NODE_ENV=production`) saat aplikasi
diakses lewat HTTPS. Jangan pernah meng-commit file `.env`.

```bash
npm start
```

- Halaman login: <http://localhost:3000>
- Pemeriksaan server dan basis data: <http://localhost:3000/api/health>
- Setelah login, admin diarahkan ke `/pages/dashboard.html` dan kasir ke
  `/pages/kasir.html`. Kedua halaman menolak akses tanpa sesi.

## Autentikasi

- `POST /api/auth/login` — masuk dengan `username` dan `password`.
- `POST /api/auth/logout` — keluar dan menghapus sesi.
- `GET /api/auth/me` — data pengguna yang sedang masuk.
- `GET /api/users` — daftar pengguna tanpa hash password (khusus admin).

Password diverifikasi dengan bcrypt, ID sesi dibuat ulang saat login, cookie
memakai `httpOnly` dan `sameSite=lax`, dan percobaan login dibatasi 10 kegagalan
per 15 menit per alamat IP. Sesi disimpan di memori proses server, sehingga
restart server akan mengakhiri semua sesi aktif.

## Produk dan kategori

- Halaman kelola produk: <http://localhost:3000/pages/products.html> (khusus
  admin, tersedia tautannya dari dashboard). Kasir yang membukanya mendapat
  `403`.
- `GET /api/products` — daftar produk dengan pencarian `q` (nama/barcode) dan
  filter `category_id`; admin dapat menambah filter `status=active|inactive`.
  Kasir hanya menerima produk aktif tanpa `cost_price` (harga beli).
- `GET /api/products/barcode/:code` — cari produk berdasarkan barcode dengan
  aturan peran yang sama.
- `POST /api/products` dan `PUT /api/products/:id` — tambah/ubah produk (khusus
  admin). Barcode harus unik; barcode ganda ditolak `409` dan menyebut produk
  yang sudah memakainya. Stok awal dicatat sebagai mutasi `in` dengan catatan
  `Stok awal produk`. Stok tidak dapat diubah langsung lewat `PUT`.
- `POST /api/products/:id/stock` — stok masuk (`type: "in"`, jumlah positif)
  atau penyesuaian (`type: "adjust"`, jumlah boleh negatif dan wajib catatan).
  Stok tidak boleh negatif dan setiap perubahan tercatat di `stock_movements`.
- `GET/POST/PUT/DELETE /api/categories` — kelola kategori (khusus admin) beserta
  jumlah produknya. Nama ganda ditolak `409`; kategori yang masih dipakai
  produk tidak dapat dihapus.

Semua validasi dijalankan di server dan pesan kesalahan ditampilkan dalam
Bahasa Indonesia.

## Pengujian

Pastikan MySQL berjalan, lalu jalankan:

```bash
npm test
```

## Status fase

- [x] Fase 0 — Persiapan: Git, struktur folder, server Express, koneksi MySQL
- [x] Fase 1 — Database: `schema.sql`, `seed.sql` (admin, kasir, 10 produk)
- [x] Fase 2 — Autentikasi: login, logout, sesi, hak akses
- [x] Fase 3 — Produk dan kategori
- [ ] Fase 4 — Scan barcode dan input manual
- [ ] Fase 5 — Transaksi dan struk
- [ ] Fase 6 — Riwayat dan void
- [ ] Fase 7 — Laporan dan dashboard
- [ ] Fase 8 — Penyempurnaan antarmuka
- [ ] Fase 9 — Pengujian menyeluruh dan serah terima
