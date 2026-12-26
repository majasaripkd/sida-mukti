-- Additive non-destructive migration: create profil_riwayat_skrining_warga table
-- Stores latest screening history, risk behaviors, and initial historical data per resident
-- separately from immutable visit snapshots in hasil_skrining.
-- Does not alter or drop any existing table or modify existing data.

CREATE TABLE IF NOT EXISTS "profil_riwayat_skrining_warga" (
    "id" SERIAL NOT NULL,
    "warga_id" INTEGER NOT NULL,
    "riwayat_perilaku_k3" JSONB,
    "riwayat_perilaku_k2_anak_remaja" JSONB,
    "data_awal_bayi_balita_apras" JSONB,
    "data_awal_ibu_hamil" JSONB,
    "data_awal_ibu_nifas_menyusui" JSONB,
    "pengedit_kader_id" INTEGER,
    "pengedit_nama_snapshot" VARCHAR(100),
    "pengedit_modul" VARCHAR(50),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "profil_riwayat_skrining_warga_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "profil_riwayat_skrining_warga_warga_id_key"
    ON "profil_riwayat_skrining_warga"("warga_id");

CREATE INDEX IF NOT EXISTS "profil_riwayat_skrining_warga_pengedit_kader_id_updated_at_idx"
    ON "profil_riwayat_skrining_warga"("pengedit_kader_id", "updated_at" DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profil_riwayat_skrining_warga_warga_id_fkey'
  ) THEN
    ALTER TABLE "profil_riwayat_skrining_warga"
      ADD CONSTRAINT "profil_riwayat_skrining_warga_warga_id_fkey"
      FOREIGN KEY ("warga_id") REFERENCES "master_warga"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profil_riwayat_skrining_warga_pengedit_kader_id_fkey'
  ) THEN
    ALTER TABLE "profil_riwayat_skrining_warga"
      ADD CONSTRAINT "profil_riwayat_skrining_warga_pengedit_kader_id_fkey"
      FOREIGN KEY ("pengedit_kader_id") REFERENCES "kader"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
