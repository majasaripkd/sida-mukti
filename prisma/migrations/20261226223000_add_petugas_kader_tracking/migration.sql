-- Additive non-destructive migration: petugas kader tracking per shift
-- Adds nullable FK columns (onDelete: SetNull), permanent name snapshots,
-- and lightweight indexes on riwayat_pendaftaran and hasil_skrining.
-- Existing records remain intact with NULL values in all new columns.

ALTER TABLE "riwayat_pendaftaran"
  ADD COLUMN IF NOT EXISTS "petugas_kader_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "petugas_nama_snapshot" VARCHAR(100);

ALTER TABLE "hasil_skrining"
  ADD COLUMN IF NOT EXISTS "pencatat_kader_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "pencatat_nama_snapshot" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "pengedit_kader_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "pengedit_nama_snapshot" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "pengedit_modul" VARCHAR(50),
  ADD COLUMN IF NOT EXISTS "diperbarui_pada" TIMESTAMP(3);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'riwayat_pendaftaran_petugas_kader_id_fkey'
  ) THEN
    ALTER TABLE "riwayat_pendaftaran"
      ADD CONSTRAINT "riwayat_pendaftaran_petugas_kader_id_fkey"
      FOREIGN KEY ("petugas_kader_id") REFERENCES "kader"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'hasil_skrining_pencatat_kader_id_fkey'
  ) THEN
    ALTER TABLE "hasil_skrining"
      ADD CONSTRAINT "hasil_skrining_pencatat_kader_id_fkey"
      FOREIGN KEY ("pencatat_kader_id") REFERENCES "kader"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'hasil_skrining_pengedit_kader_id_fkey'
  ) THEN
    ALTER TABLE "hasil_skrining"
      ADD CONSTRAINT "hasil_skrining_pengedit_kader_id_fkey"
      FOREIGN KEY ("pengedit_kader_id") REFERENCES "kader"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "riwayat_pendaftaran_petugas_kader_id_tanggal_pendaftaran_idx"
  ON "riwayat_pendaftaran"("petugas_kader_id", "tanggal_pendaftaran" DESC);

CREATE INDEX IF NOT EXISTS "riwayat_pendaftaran_tanggal_pendaftaran_idx"
  ON "riwayat_pendaftaran"("tanggal_pendaftaran" DESC);

CREATE INDEX IF NOT EXISTS "hasil_skrining_pencatat_kader_id_tanggal_kunjungan_idx"
  ON "hasil_skrining"("pencatat_kader_id", "tanggal_kunjungan" DESC);

CREATE INDEX IF NOT EXISTS "hasil_skrining_pengedit_kader_id_diperbarui_pada_idx"
  ON "hasil_skrining"("pengedit_kader_id", "diperbarui_pada" DESC);

CREATE INDEX IF NOT EXISTS "hasil_skrining_diperbarui_pada_idx"
  ON "hasil_skrining"("diperbarui_pada" DESC);
