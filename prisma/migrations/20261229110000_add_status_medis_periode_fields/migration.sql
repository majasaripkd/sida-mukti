-- Additive non-destructive migration: add optional nullable period, date, source, and note columns
-- to riwayat_status_medis and siklus_reproduksi for Status Ibu duration & estimation tracking.
-- Does not drop, rename, change data types, or modify any existing rows.

ALTER TABLE "riwayat_status_medis"
ADD COLUMN IF NOT EXISTS "tanggal_mulai_efektif" DATE,
ADD COLUMN IF NOT EXISTS "estimasi_selesai" DATE,
ADD COLUMN IF NOT EXISTS "sumber_tanggal_mulai" VARCHAR(30),
ADD COLUMN IF NOT EXISTS "catatan_status" VARCHAR(255);

ALTER TABLE "siklus_reproduksi"
ADD COLUMN IF NOT EXISTS "hpht" DATE,
ADD COLUMN IF NOT EXISTS "hpl_estimasi" DATE;
