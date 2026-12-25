# KasirKu

Aplikasi kasir berbasis web dengan scan barcode. Proyek dibangun bertahap
sesuai PRD; status saat ini adalah **Fase 4 — Scan Barcode dan Input Manual**.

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

## HTTPS lokal (kamera di HP)

Browser hanya mengizinkan kamera di alamat HTTPS atau `localhost`. Membuka
`http://192.168.x.x:3000` dari HP **tidak akan bisa** menyalakan kamera. Agar
kamera HP dapat dipakai, jalankan server dengan HTTPS dan sertifikat lokal yang
dipercaya perangkat.

1. Buat sertifikat lokal di folder `certs/` (folder ini diabaikan Git).

   Cara yang disarankan (mkcert) agar sertifikat dapat dipercaya di HP:

   ```powershell
   mkcert -install
   mkcert -key-file certs/server-key.pem -cert-file certs/server-cert.pem localhost 127.0.0.1 192.168.1.10
   ```

   Ganti `192.168.1.10` dengan IP LAN laptop (lihat `ipconfig`). Salin
   `rootCA.pem` dari `mkcert -CAROOT` ke HP lalu pasang dan tandai sebagai
   sertifikat CA tepercaya.

   Alternatif tanpa mkcert untuk pengujian di laptop (OpenSSL bawaan Git untuk
   Windows):

   ```powershell
   & 'C:\Program Files\Git\usr\bin\openssl.exe' req -x509 -newkey rsa:2048 -nodes `
     -keyout certs/server-key.pem -out certs/server-cert.pem -days 365 `
     -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
   ```

   Sertifikat self-signed cukup untuk laptop setelah peringatan browser
   diterima. Untuk kamera di HP, gunakan mkcert atau pasang sertifikat tersebut
   sebagai CA tepercaya; browser dapat memblokir kamera bila sertifikat tidak
   dipercaya.

2. Aktifkan HTTPS di `.env`:

   ```dotenv
   HTTPS_ENABLED=true
   HTTPS_KEY=certs/server-key.pem
   HTTPS_CERT=certs/server-cert.pem
   COOKIE_SECURE=true
   ```

   Lokasi berkas boleh relatif terhadap akar proyek atau absolut. Server gagal
   cepat dengan pesan Bahasa Indonesia bila berkas kunci/sertifikat tidak ada
   atau kosong, dan memberi peringatan bila `COOKIE_SECURE` belum `true`.

3. Jalankan `npm start`. Log akan menampilkan
   `KasirKu berjalan di https://localhost:3000`.

4. Untuk mengakses dari HP: sambungkan HP dan laptop ke WiFi yang sama, izinkan
   port 3000 di Windows Firewall, buka `https://<IP-laptop>:3000` dari HP, lalu
   izinkan kamera saat diminta.

HSTS hanya diaktifkan saat `NODE_ENV=production`, sehingga browser pengembang
tidak mengunci `localhost` ke HTTPS. Jangan pernah meng-commit `.env` maupun
isi `certs/`.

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

## Scan barcode dan input manual

- Halaman kasir: <http://localhost:3000/pages/kasir.html> (untuk admin dan
  kasir; kasir diarahkan ke sini setelah login).
- Panel **Scan barcode** menyalakan kamera belakang (`facingMode: environment`)
  lewat tombol **Mulai scan** dan dapat dihentikan dengan **Hentikan kamera**.
  Format yang didukung: EAN-13, EAN-8, UPC-A, dan Code 128. Barcode yang sama
  diabaikan selama 1,5 detik; saat produk ditemukan terdengar beep Web Audio
  880 Hz. Barcode UPC-A 12 digit dan EAN-13 berawalan nol dicoba sebagai
  kandidat berurutan.
- Panel **Hasil** menampilkan nama, harga jual, stok, kategori, dan satuan
  produk. Harga beli (`cost_price`) tidak pernah ditampilkan atau dikirim ke
  halaman kasir.
- Bila kamera ditolak, tidak ditemukan, sedang dipakai, tidak didukung, atau
  halaman dibuka tanpa HTTPS, tampil pesan dan langkah perbaikan berbahasa
  Indonesia beserta tombol untuk memfokuskan kolom input manual.
- **Input manual** mencari produk berdasarkan nama atau barcode (jeda 300 ms)
  dan menampilkan daftar hasil yang dapat dipilih. Barcode lengkap juga dapat
  diketik lalu dikirim dengan Enter atau tombol **Cari**.
- Barcode belum terdaftar: admin mendapat tautan
  `/pages/products.html?barcode=<kode>` yang membuka dialog **Tambah produk**
  dengan barcode sudah terisi; kasir diminta menghubungi admin. Produk nonaktif
  yang dicari admin ditandai dan diberi tautan
  `/pages/products.html?q=<barcode>`; kasir tidak dapat menjual produk nonaktif.
- Halaman produk membaca query `?barcode=` (buka dialog tambah dengan barcode
  terisi) dan `?q=` (isi kolom pencarian lalu filter daftar produk).
- Library `html5-qrcode` v2.3.9 (lisensi Apache-2.0) disimpan lokal di
  `public/vendor/html5-qrcode.min.js` beserta `html5-qrcode.LICENSE.txt`; tidak
  ada permintaan ke CDN. Pembungkus kamera, cooldown, beep, dan pemetaan error
  berada di `public/js/scanner.js` agar mudah diganti.

## Pengujian

Pastikan MySQL berjalan, lalu jalankan:

```bash
npm test
```

Pengujian otomatis mencakup autentikasi, API produk/kategori, konfigurasi
HTTPS, aset dan halaman kasir, helper scanner (format, cooldown, beep, error),
serta prefill query halaman produk. Verifikasi Fase 4 di browser juga dilakukan
dengan Chrome headless dan kamera palsu berisi barcode EAN-13 produk seed pada
HTTPS lokal. Kamera belakang fisik di HP tetap perlu diuji manual dengan
sertifikat HTTPS yang dipercaya (lihat bagian HTTPS lokal).

## Status fase

- [x] Fase 0 — Persiapan: Git, struktur folder, server Express, koneksi MySQL
- [x] Fase 1 — Database: `schema.sql`, `seed.sql` (admin, kasir, 10 produk)
- [x] Fase 2 — Autentikasi: login, logout, sesi, hak akses
- [x] Fase 3 — Produk dan kategori
- [x] Fase 4 — Scan barcode dan input manual
- [ ] Fase 5 — Transaksi dan struk
- [ ] Fase 6 — Riwayat dan void
- [ ] Fase 7 — Laporan dan dashboard
- [ ] Fase 8 — Penyempurnaan antarmuka
- [ ] Fase 9 — Pengujian menyeluruh dan serah terima
