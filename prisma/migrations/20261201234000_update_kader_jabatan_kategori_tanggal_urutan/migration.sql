-- Additive non-destructive migration for table `kader`
-- 1. Ensure `jabatan` supports up to VARCHAR(50) and drop implicit 'Kader' default
ALTER TABLE "kader" ALTER COLUMN "jabatan" TYPE VARCHAR(50);
ALTER TABLE "kader" ALTER COLUMN "jabatan" DROP DEFAULT;

-- 2. Make `tanggal_lahir` optional (nullable)
ALTER TABLE "kader" ALTER COLUMN "tanggal_lahir" DROP NOT NULL;

-- 3. Add `kategori_kader` ('Kader K2' | 'Kader K3') and backfill all existing rows to 'Kader K2'
ALTER TABLE "kader"
    ADD COLUMN IF NOT EXISTS "kategori_kader" VARCHAR(20) NOT NULL DEFAULT 'Kader K2';

UPDATE "kader"
SET "kategori_kader" = 'Kader K2'
WHERE "kategori_kader" IS NULL OR TRIM("kategori_kader") = '';

-- 4. Add `urutan_tampil` and backfill sequentially by `id` for existing rows (only when first added)
DO $$
DECLARE
    has_urutan_col BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'kader'
          AND column_name = 'urutan_tampil'
    ) INTO has_urutan_col;

    IF NOT has_urutan_col THEN
        ALTER TABLE "kader" ADD COLUMN "urutan_tampil" INTEGER NOT NULL DEFAULT 1;
        WITH ranked AS (
            SELECT "id", ROW_NUMBER() OVER (ORDER BY "id" ASC) AS rn
            FROM "kader"
        )
        UPDATE "kader" AS k
        SET "urutan_tampil" = ranked.rn
        FROM ranked
        WHERE k."id" = ranked."id";
    END IF;
END $$;
