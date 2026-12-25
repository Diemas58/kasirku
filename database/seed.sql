-- Data awal KasirKu. Aman diimpor ulang: baris yang sudah ada tidak diubah.
-- password_hash di bawah adalah bcrypt cost 12 dari password acak yang kuat;
-- password aslinya tidak disimpan di repositori.

USE kasir_db;

INSERT INTO users (id, name, username, password_hash, role, is_active) VALUES
  (1, 'Administrator', 'admin', '$2b$12$XXz6cL4ZMbLhnLals7DOSesXK6/0V3hNGlMSc4Gx55w0XispT6YgG', 'admin', TRUE),
  (2, 'Kasir Toko', 'kasir', '$2b$12$TglIEbV14cO7aSyNsfEV5ewG1ALdZWZ4FPMNtqSTC8QO42E6PVTbu', 'cashier', TRUE)
ON DUPLICATE KEY UPDATE id = id;

INSERT INTO categories (id, name) VALUES
  (1, 'Minuman'),
  (2, 'Makanan Ringan'),
  (3, 'Sembako'),
  (4, 'Perawatan Diri')
ON DUPLICATE KEY UPDATE id = id;

INSERT INTO products (
  id, category_id, barcode, name, unit, cost_price, sell_price, stock, min_stock, is_active
) VALUES
  (1, 1, '8990000000013', 'Air Mineral 600 ml', 'botol', 2500, 4000, 48, 12, TRUE),
  (2, 1, '8990000000020', 'Teh Botol 350 ml', 'botol', 3500, 5000, 36, 12, TRUE),
  (3, 1, '8990000000037', 'Kopi Sachet 20 g', 'sachet', 1500, 2500, 60, 20, TRUE),
  (4, 2, '8990000000044', 'Keripik Kentang 60 g', 'bungkus', 6000, 9000, 24, 6, TRUE),
  (5, 2, '8990000000051', 'Biskuit Cokelat 120 g', 'bungkus', 7000, 10500, 18, 6, TRUE),
  (6, 3, '8990000000068', 'Beras 1 kg', 'bungkus', 11000, 13500, 20, 5, TRUE),
  (7, 3, '8990000000075', 'Gula Pasir 1 kg', 'bungkus', 14000, 17000, 15, 5, TRUE),
  (8, 3, '8990000000082', 'Minyak Goreng 1 L', 'botol', 16000, 19500, 3, 5, TRUE),
  (9, 4, '8990000000099', 'Sabun Mandi 100 g', 'pcs', 4000, 6500, 30, 8, TRUE),
  (10, 4, '8990000000105', 'Pasta Gigi 120 g', 'pcs', 9000, 13000, 10, 3, TRUE)
ON DUPLICATE KEY UPDATE id = id;

INSERT INTO settings (id, store_name, address, receipt_note) VALUES
  (1, 'Toko KasirKu', '', 'Terima kasih telah berbelanja.')
ON DUPLICATE KEY UPDATE id = id;
