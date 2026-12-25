# PRD & Workflow: Aplikasi Kasir dengan Scan Barcode

Dokumen kerja untuk AI agent · Versi 1.0 · 25 Desember 2026

## 1. Ringkasan produk

Aplikasi kasir berbasis web untuk toko kecil hingga menengah. Kasir memindai barcode produk dengan kamera HP, sistem menghitung total, mencatat pembayaran, mengurangi stok, dan menyajikan laporan penjualan.

**Tujuan v1**

- Produk masuk ke keranjang dalam waktu kurang dari 2 detik setelah barcode terlihat jelas.
- Satu transaksi 5 item selesai dalam kurang dari 1 menit.
- Total laporan selalu sama dengan jumlah transaksi yang tercatat.
- Nyaman dipakai di HP (lebar mulai 360 px) dan laptop.

**Di luar cakupan v1:** mode offline, multi-cabang, integrasi payment gateway, akuntansi lengkap, dan aplikasi native.

**Asumsi (ubah bila tidak sesuai):** satu toko, mata uang Rupiah, zona waktu Asia/Jakarta, backend JavaScript berjalan di Node.js, pembayaran QRIS dan transfer dicatat manual.

## 2. Pengguna dan hak akses

| Fitur | Admin (pemilik) | Kasir |
| --- | --- | --- |
| Transaksi dan scan | Ya | Ya |
| Lihat produk dan stok | Ya | Ya |
| Tambah, ubah, nonaktifkan produk | Ya | Tidak |
| Penyesuaian stok | Ya | Tidak |
| Riwayat transaksi | Semua | Milik sendiri, hari ini |
| Batalkan (void) transaksi | Ya | Tidak |
| Laporan dan laba | Ya | Tidak |
| Kelola pengguna dan pengaturan toko | Ya | Tidak |

## 3. Kebutuhan fungsional

Prioritas: P0 wajib ada di rilis pertama, P1 menyusul.

| ID | Fitur | Kriteria diterima | Prioritas |
| --- | --- | --- | --- |
| F01 | Login dan logout | Password di-hash; halaman dan API menolak akses tanpa sesi | P0 |
| F02 | Kelola produk | Nama, barcode unik, kategori, harga beli, harga jual, stok, stok minimum, satuan, status aktif | P0 |
| F03 | Scan barcode | Kamera belakang; EAN-13, EAN-8, UPC-A, Code 128; bunyi beep saat berhasil | P0 |
| F04 | Input manual | Cari nama atau ketik barcode bila kamera gagal | P0 |
| F05 | Keranjang | Scan barang sama menambah qty; qty bisa diubah atau dihapus; total otomatis | P0 |
| F06 | Pembayaran | Tunai (hitung kembalian), QRIS, transfer; diskon nominal per transaksi | P0 |
| F07 | Stok otomatis | Berkurang saat transaksi, kembali saat void; tidak boleh negatif | P0 |
| F08 | Struk | Tampil di layar dan bisa dicetak lewat browser (lebar 58 mm) | P0 |
| F09 | Riwayat dan void | Filter tanggal dan kasir; void wajib alasan, data tidak dihapus | P0 |
| F10 | Laporan | Harian, mingguan, bulanan, rentang tanggal bebas | P0 |
| F11 | Dashboard | Omzet hari ini, jumlah transaksi, laba kotor, stok menipis, grafik 7 hari | P0 |
| F12 | Kategori | Tambah, ubah, hapus bila tidak dipakai | P1 |
| F13 | Riwayat stok | Setiap perubahan stok tercatat beserta alasan dan pelakunya | P1 |
| F14 | Ekspor CSV | Laporan dan daftar produk | P1 |
| F15 | Pengaturan | Nama toko, alamat, catatan struk, kelola kasir | P1 |

### Definisi laporan

- **Omzet:** jumlah total transaksi berstatus `paid` (sudah dikurangi diskon).
- **Laba kotor:** omzet dikurangi jumlah (harga beli saat transaksi × qty).
- **Harian:** pukul 00.00–23.59 WIB. **Mingguan:** Senin–Minggu. **Bulanan:** bulan kalender.
- Laporan juga menampilkan jumlah transaksi, item terjual, rata-rata per transaksi, produk terlaris, dan rincian metode pembayaran.
- Transaksi `void` tidak dihitung.

## 4. Alur pengguna

### Alur transaksi

1. Kasir login lalu masuk ke halaman Kasir.
2. Kasir menekan **Scan** dan mengarahkan kamera ke barcode.
3. Sistem mencari produk. Jika ditemukan, produk masuk keranjang dengan bunyi beep.
4. Barcode yang sama diabaikan selama 1,5 detik agar tidak terhitung dobel.
5. Kasir memeriksa qty, mengisi diskon bila ada, lalu memilih metode bayar.
6. Server memvalidasi stok dan menghitung ulang total, lalu menyimpan transaksi.
7. Struk tampil. Kasir mencetak atau memulai transaksi baru.

### Kondisi khusus

| Kondisi | Perilaku sistem |
| --- | --- |
| Barcode belum terdaftar | Admin ditawari tambah produk dengan barcode terisi; kasir diminta menghubungi admin |
| Stok tidak cukup | Tampilkan nama barang dan sisa stok; transaksi ditolak |
| Izin kamera ditolak | Tampilkan cara mengaktifkan izin dan kolom input manual |
| Koneksi putus saat bayar | Keranjang tetap ada; kirim ulang tidak membuat transaksi ganda |

### Alur tambah produk

Admin membuka Produk, menekan Tambah, memindai barcode, mengisi data, lalu menyimpan. Barcode yang sudah terpakai ditolak dengan menyebut nama produknya.

## 5. Desain antarmuka

### Palet warna coklat

| Token CSS | Warna | Pemakaian |
| --- | --- | --- |
| `--coffee-900` | #3E2723 | Sidebar, header |
| `--coffee-700` | #6D4C41 | Tombol utama (teks putih) |
| `--coffee-800` | #5D4037 | Hover tombol |
| `--caramel` | #C8A27A | Aksen, menu aktif (teks gelap) |
| `--latte` | #EFE3D3 | Kartu sekunder, garis |
| `--cream` | #FAF6F0 | Latar halaman |
| `--surface` | #FFFFFF | Kartu, tabel |
| `--text` | #2B1B17 | Teks utama |
| `--success` | #2E7D32 | Berhasil |
| `--danger` | #B3261E | Hapus, void, error |

### Halaman

1. Login
2. Dashboard
3. Kasir (scan, keranjang, bayar)
4. Produk dan kategori
5. Riwayat transaksi dan struk
6. Laporan
7. Pengaturan dan pengguna

### Aturan UI

- Desain mobile-first. Menu di bawah layar pada HP, sidebar pada laptop.
- Area sentuh minimal 44 px; total belanja selalu terlihat.
- Font sistem atau Inter; format angka `Rp12.500`.
- Setiap halaman punya keadaan memuat, kosong, dan gagal.

## 6. Teknologi dan arsitektur

| Lapisan | Pilihan |
| --- | --- |
| Frontend | HTML, CSS, JavaScript murni (ES modules) |
| Backend | Node.js LTS + Express |
| Database | MySQL dari Laragon, driver `mysql2` |
| Scan | `html5-qrcode`, disimpan lokal di proyek |
| Keamanan | `bcrypt`, `express-session`, `helmet`, `express-rate-limit` |
| Konfigurasi | `dotenv` |

Express menyajikan frontend dan API dari satu alamat, sehingga tidak perlu pengaturan CORS. Library `html5-qrcode` sederhana dipakai, tetapi pengembangannya sudah tidak aktif. Karena itu, bungkus dalam satu modul `scanner.js` agar mudah diganti, misalnya dengan paket `barcode-detector`.

### Penting: kamera HP butuh HTTPS

Browser hanya mengizinkan kamera di HTTPS atau `localhost`. Membuka `http://192.168.x.x:3000` dari HP **tidak akan bisa** menyalakan kamera. Untuk pengembangan:

1. Pasang `mkcert`, lalu buat sertifikat untuk IP laptop.
2. Jalankan Express dengan modul `https` memakai sertifikat tersebut.
3. Pasang sertifikat root mkcert di HP dan tandai sebagai tepercaya.
4. Sambungkan HP dan laptop ke WiFi yang sama; izinkan port 3000 di Windows Firewall.

### Struktur folder

```text
kasir-app/
  server/
    index.js
    config/db.js
    middleware/   (auth, role, error)
    routes/       (auth, products, sales, reports, users)
    services/     (saleService, reportService)
  public/
    index.html
    pages/
    css/          (tokens.css, base.css, pages.css)
    js/           (api.js, scanner.js, cart.js, format.js)
    vendor/
  database/       (schema.sql, seed.sql)
  certs/
  .env.example
  package.json
```

## 7. Skema database

Semua nilai uang disimpan sebagai bilangan bulat Rupiah, bukan desimal pecahan.

```sql
CREATE DATABASE IF NOT EXISTS kasir_db CHARACTER SET utf8mb4;
USE kasir_db;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  username VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin','cashier') NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  category_id INT NULL,
  barcode VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  unit VARCHAR(20) NOT NULL DEFAULT 'pcs',
  cost_price BIGINT UNSIGNED NOT NULL DEFAULT 0,
  sell_price BIGINT UNSIGNED NOT NULL,
  stock INT UNSIGNED NOT NULL DEFAULT 0,
  min_stock INT UNSIGNED NOT NULL DEFAULT 5,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  FOREIGN KEY (category_id) REFERENCES categories(id)
);

CREATE TABLE sales (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoice_no VARCHAR(30) UNIQUE,
  request_id CHAR(36) NOT NULL UNIQUE,
  user_id INT NOT NULL,
  subtotal BIGINT UNSIGNED NOT NULL,
  discount BIGINT UNSIGNED NOT NULL DEFAULT 0,
  total BIGINT UNSIGNED NOT NULL,
  payment_method ENUM('cash','qris','transfer') NOT NULL,
  paid_amount BIGINT UNSIGNED NOT NULL,
  change_amount BIGINT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('paid','void') NOT NULL DEFAULT 'paid',
  void_reason VARCHAR(255) NULL,
  voided_by INT NULL,
  voided_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sales_date (created_at, status),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (voided_by) REFERENCES users(id)
);

CREATE TABLE sale_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sale_id INT NOT NULL,
  product_id INT NOT NULL,
  product_name VARCHAR(150) NOT NULL,
  cost_price BIGINT UNSIGNED NOT NULL,
  sell_price BIGINT UNSIGNED NOT NULL,
  qty INT UNSIGNED NOT NULL,
  subtotal BIGINT UNSIGNED NOT NULL,
  FOREIGN KEY (sale_id) REFERENCES sales(id),
  FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE stock_movements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  product_id INT NOT NULL,
  user_id INT NOT NULL,
  type ENUM('in','sale','void','adjust') NOT NULL,
  qty_change INT NOT NULL,
  note VARCHAR(255) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE settings (
  id TINYINT PRIMARY KEY DEFAULT 1,
  store_name VARCHAR(100) NOT NULL,
  address VARCHAR(255) NULL,
  receipt_note VARCHAR(255) NULL
);
```

## 8. Rancangan API

| Method | Endpoint | Fungsi | Akses |
| --- | --- | --- | --- |
| POST | /api/auth/login, /api/auth/logout | Masuk dan keluar | Publik / login |
| GET | /api/auth/me | Data sesi | Login |
| GET | /api/products?q= | Daftar dan cari | Login |
| GET | /api/products/barcode/:code | Cari hasil scan | Login |
| POST, PUT | /api/products, /api/products/:id | Tambah dan ubah | Admin |
| POST | /api/products/:id/stock | Penyesuaian stok | Admin |
| GET, POST, PUT, DELETE | /api/categories | Kategori | Admin |
| POST | /api/sales | Simpan transaksi | Login |
| GET | /api/sales, /api/sales/:id | Riwayat dan struk | Sesuai peran |
| POST | /api/sales/:id/void | Batalkan | Admin |
| GET | /api/reports/summary?from=&to=&group= | Rekap per hari, minggu, bulan | Admin |
| GET | /api/reports/top-products?from=&to= | Produk terlaris | Admin |
| GET, POST, PUT | /api/users, /api/settings | Pengguna dan toko | Admin |

Format respons seragam: `{ "success": true, "data": ... }` atau `{ "success": false, "message": "..." }`. Respons untuk kasir tidak boleh memuat harga beli.

### Aturan simpan transaksi

1. Klien hanya mengirim `request_id`, daftar `product_id` dan `qty`, diskon, metode bayar, dan uang diterima.
2. Jika `request_id` sudah ada, kembalikan transaksi lama.
3. Buka transaksi database; kunci baris produk dengan `SELECT ... FOR UPDATE`.
4. Validasi produk aktif, stok, diskon tidak melebihi subtotal, dan uang cukup.
5. Hitung semua harga dari database, bukan dari klien.
6. Simpan `sales`, `sale_items`, `stock_movements`, dan kurangi stok.
7. Commit; jika ada kegagalan, rollback seluruhnya.

## 9. Kebutuhan non-fungsional

- **Keamanan:** query berparameter, validasi input di server, cookie `httpOnly`, `secure`, dan `sameSite`, pembatasan percobaan login, `.env` tidak masuk Git.
- **Kinerja:** pencarian barcode di bawah 300 ms pada jaringan lokal dengan 5.000 produk.
- **Keandalan:** backup database harian dengan `mysqldump` dan uji pemulihannya.
- **Kompatibilitas:** Chrome Android dan Safari iOS versi terbaru.

## 10. Workflow pengerjaan untuk AI agent

Kerjakan berurutan. Jangan lanjut sebelum kriteria selesai terpenuhi.

| Fase | Tugas | Kriteria selesai |
| --- | --- | --- |
| 0. Persiapan | Cek Laragon, `node -v`, inisialisasi Git dan struktur folder | Server menyala dan terhubung ke MySQL |
| 1. Database | `schema.sql`, `seed.sql` (admin, kasir, 10 produk) | Impor bersih tanpa error |
| 2. Autentikasi | Login, sesi, hak akses | Kasir ditolak di endpoint admin |
| 3. Produk | API dan halaman produk, kategori | Barcode ganda ditolak |
| 4. Scan (uji dini) | HTTPS, `scanner.js`, input manual | Barcode asli terbaca di HP |
| 5. Transaksi | Keranjang, bayar, stok, struk | Total dan stok benar; klik ganda tidak menggandakan |
| 6. Riwayat | Filter, detail, void | Void mengembalikan stok satu kali saja |
| 7. Laporan | Dashboard, rekap, grafik, CSV | Angka cocok dengan data uji |
| 8. Penyempurnaan | Tema, responsif, keadaan error | Nyaman di layar 360 px |
| 9. Pengujian dan serah terima | Uji skenario, README, backup | Semua P0 lulus |

### Skenario uji wajib

- Scan barang yang sama dua kali menghasilkan qty 2.
- Beli melebihi stok ditolak dan tidak ada data yang tersimpan.
- Dua HP membeli stok terakhir bersamaan: hanya satu berhasil.
- Harga produk diubah: transaksi lama dan laba lama tetap sama.
- Transaksi pukul 23.59 dan 00.01 WIB masuk hari yang berbeda.
- Transaksi void hilang dari omzet.

## 11. Instruksi untuk AI agent

Salin teks ini sebagai prompt pertama, bersama seluruh dokumen.

```text
Kamu adalah full-stack developer. Bangun aplikasi kasir sesuai PRD terlampir.

Aturan:
1. Gunakan HTML, CSS, JavaScript murni, Node.js + Express, dan MySQL (Laragon).
   Jangan menambah framework tanpa persetujuan saya.
2. Kerjakan satu fase per langkah, mulai dari Fase 0.
3. Sebelum menulis kode, jelaskan rencana singkat fase tersebut.
4. Setelah selesai, jalankan pengujian, laporkan hasil apa adanya,
   sebutkan file yang berubah, lalu tunggu persetujuan saya.
5. Ikuti skema, API, dan palet warna di PRD. Jika perlu berubah, tanyakan dulu.
6. Jangan menyimpan password atau rahasia di kode.
7. Jangan menghapus data atau tabel tanpa izin.
8. Teks antarmuka memakai Bahasa Indonesia.
```
