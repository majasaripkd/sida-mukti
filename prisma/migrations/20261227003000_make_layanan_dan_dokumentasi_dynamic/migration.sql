-- Migrasi aditif & non-destruktif untuk mendukung layanan kesehatan dinamis
-- 1. Longgarkan NOT NULL pada kategori_layanan sambil tetap mempertahankan indeks UNIQUE
--    (PostgreSQL mengizinkan banyak nilai NULL pada UNIQUE index sehingga 4 record asli
--     dan enum kategori_layanan tetap utuh tanpa diubah/dihapus).
ALTER TABLE "layanan_kesehatan"
  ALTER COLUMN "kategori_layanan" DROP NOT NULL;

-- 2. Tambahkan kolom aditif untuk urutan tampil, label singkat opsional, dan kunci ikon visual
ALTER TABLE "layanan_kesehatan"
  ADD COLUMN "urutan_tampil" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "label_fokus" VARCHAR(40),
  ADD COLUMN "ikon_key" VARCHAR(40);

-- 3. Inisialisasi urutan_tampil untuk record lama mengikuti urutan id asli
WITH ordered AS (
  SELECT "id", ROW_NUMBER() OVER (ORDER BY "id" ASC) AS rn
  FROM "layanan_kesehatan"
)
UPDATE "layanan_kesehatan" lk
SET "urutan_tampil" = ordered.rn
FROM ordered
WHERE lk."id" = ordered."id";
