-- Additive non-destructive migration: add archive metadata columns and indexes on riwayat_penugasan.
-- Does not drop, rename, change data types, or modify any existing rows.

ALTER TABLE "riwayat_penugasan"
ADD COLUMN IF NOT EXISTS "formasi_id" UUID,
ADD COLUMN IF NOT EXISTS "rw_snapshot" VARCHAR(20),
ADD COLUMN IF NOT EXISTS "sumber_formasi" VARCHAR(20);

CREATE INDEX IF NOT EXISTS "riwayat_penugasan_created_at_idx" ON "riwayat_penugasan"("created_at" DESC);
CREATE INDEX IF NOT EXISTS "riwayat_penugasan_formasi_id_idx" ON "riwayat_penugasan"("formasi_id");
