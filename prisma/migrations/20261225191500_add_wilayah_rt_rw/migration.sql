-- Additive non-destructive migration: dynamic RT/RW management & master_warga(rt_rw) index

CREATE TABLE IF NOT EXISTS "wilayah_rw" (
    "id" SERIAL NOT NULL,
    "kode_rw" VARCHAR(2) NOT NULL,
    "label" VARCHAR(30) NOT NULL,
    "urutan" SMALLINT NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" VARCHAR(100),

    CONSTRAINT "wilayah_rw_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "wilayah_rw_kode_rw_key"
    ON "wilayah_rw"("kode_rw");

CREATE INDEX IF NOT EXISTS "wilayah_rw_is_active_urutan_kode_rw_idx"
    ON "wilayah_rw"("is_active", "urutan", "kode_rw");

CREATE TABLE IF NOT EXISTS "wilayah_rt" (
    "id" SERIAL NOT NULL,
    "rw_id" INTEGER NOT NULL,
    "kode_rw" VARCHAR(2) NOT NULL,
    "kode_rt" VARCHAR(2) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" VARCHAR(100),

    CONSTRAINT "wilayah_rt_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'wilayah_rt_rw_id_fkey'
    ) THEN
        ALTER TABLE "wilayah_rt"
            ADD CONSTRAINT "wilayah_rt_rw_id_fkey"
            FOREIGN KEY ("rw_id") REFERENCES "wilayah_rw"("id")
            ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "wilayah_rt_rw_id_kode_rt_key"
    ON "wilayah_rt"("rw_id", "kode_rt");

CREATE UNIQUE INDEX IF NOT EXISTS "wilayah_rt_kode_rw_kode_rt_key"
    ON "wilayah_rt"("kode_rw", "kode_rt");

CREATE INDEX IF NOT EXISTS "wilayah_rt_kode_rw_is_active_kode_rt_idx"
    ON "wilayah_rt"("kode_rw", "is_active", "kode_rt");

CREATE TABLE IF NOT EXISTS "riwayat_perubahan_wilayah" (
    "id" SERIAL NOT NULL,
    "aksi" VARCHAR(40) NOT NULL,
    "target_tipe" VARCHAR(10) NOT NULL,
    "target_kode" VARCHAR(20) NOT NULL,
    "detail_json" JSONB,
    "ringkasan_perubahan" TEXT NOT NULL,
    "jumlah_warga_dampak" INTEGER NOT NULL DEFAULT 0,
    "diubah_oleh_modul" VARCHAR(50) NOT NULL,
    "nama_aktor_snapshot" VARCHAR(100) NOT NULL,
    "diperbarui_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "riwayat_perubahan_wilayah_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "riwayat_perubahan_wilayah_diperbarui_pada_idx"
    ON "riwayat_perubahan_wilayah"("diperbarui_pada" DESC);

-- Restore index on master_warga(rt_rw) for fast RT/RW filtering
CREATE INDEX IF NOT EXISTS "master_warga_rt_rw_idx"
    ON "master_warga"("rt_rw");

-- Idempotent seed: RW 01 - RW 05 default canonical values
INSERT INTO "wilayah_rw" ("kode_rw", "label", "urutan", "is_active", "updated_at", "updated_by")
VALUES
    ('01', 'RW 01', 1, true, CURRENT_TIMESTAMP, 'Sistem (Seed Awal)'),
    ('02', 'RW 02', 2, true, CURRENT_TIMESTAMP, 'Sistem (Seed Awal)'),
    ('03', 'RW 03', 3, true, CURRENT_TIMESTAMP, 'Sistem (Seed Awal)'),
    ('04', 'RW 04', 4, true, CURRENT_TIMESTAMP, 'Sistem (Seed Awal)'),
    ('05', 'RW 05', 5, true, CURRENT_TIMESTAMP, 'Sistem (Seed Awal)')
ON CONFLICT ("kode_rw") DO NOTHING;

-- Idempotent seed: any extra RW already recorded in existing operational/historical tables
WITH existing_rw AS (
    SELECT DISTINCT LPAD(btrim(split_part(btrim(val), '/', 2)), 2, '0') AS kode_rw
    FROM (
        SELECT "rt_rw" AS val FROM "master_warga"
        UNION
        SELECT "rt_rw" AS val FROM "kader"
        UNION
        SELECT "rt_rw" AS val FROM "bidan"
        UNION
        SELECT "rt_rw_saat_daftar" AS val FROM "riwayat_pendaftaran"
        UNION
        SELECT "rt_rw_snapshot" AS val FROM "snapshot_sasaran_bulanan"
    ) s
    WHERE val ~ '^\s*[0-9]{1,2}\s*/\s*[0-9]{1,2}\s*$'
      AND LPAD(btrim(split_part(btrim(val), '/', 2)), 2, '0') ~ '^(0[1-9]|[1-9][0-9])$'
    UNION
    SELECT DISTINCT LPAD(btrim(rw), 2, '0') AS kode_rw
    FROM "jadwal_posyandu"
    WHERE btrim(rw) ~ '^[0-9]{1,2}$'
      AND LPAD(btrim(rw), 2, '0') ~ '^(0[1-9]|[1-9][0-9])$'
    UNION
    SELECT DISTINCT LPAD(btrim(rt_rw_snapshot), 2, '0') AS kode_rw
    FROM "snapshot_sasaran_bulanan"
    WHERE btrim(rt_rw_snapshot) ~ '^[0-9]{1,2}$'
      AND LPAD(btrim(rt_rw_snapshot), 2, '0') ~ '^(0[1-9]|[1-9][0-9])$'
)
INSERT INTO "wilayah_rw" ("kode_rw", "label", "urutan", "is_active", "updated_at", "updated_by")
SELECT
    er.kode_rw,
    'RW ' || er.kode_rw,
    CAST(er.kode_rw AS SMALLINT),
    true,
    CURRENT_TIMESTAMP,
    'Sistem (Seed Eksisting)'
FROM existing_rw er
ON CONFLICT ("kode_rw") DO NOTHING;

-- Idempotent seed: all distinct valid RT/RW pairs already recorded in existing tables
WITH existing_rt_rw AS (
    SELECT DISTINCT
        LPAD(btrim(split_part(btrim(val), '/', 1)), 2, '0') AS kode_rt,
        LPAD(btrim(split_part(btrim(val), '/', 2)), 2, '0') AS kode_rw
    FROM (
        SELECT "rt_rw" AS val FROM "master_warga"
        UNION
        SELECT "rt_rw" AS val FROM "kader"
        UNION
        SELECT "rt_rw" AS val FROM "bidan"
        UNION
        SELECT "rt_rw_saat_daftar" AS val FROM "riwayat_pendaftaran"
        UNION
        SELECT "rt_rw_snapshot" AS val FROM "snapshot_sasaran_bulanan"
    ) s
    WHERE val ~ '^\s*[0-9]{1,2}\s*/\s*[0-9]{1,2}\s*$'
      AND LPAD(btrim(split_part(btrim(val), '/', 1)), 2, '0') ~ '^(0[1-9]|[1-9][0-9])$'
      AND LPAD(btrim(split_part(btrim(val), '/', 2)), 2, '0') ~ '^(0[1-9]|[1-9][0-9])$'
)
INSERT INTO "wilayah_rt" ("rw_id", "kode_rw", "kode_rt", "is_active", "updated_at", "updated_by")
SELECT
    w.id,
    e.kode_rw,
    e.kode_rt,
    true,
    CURRENT_TIMESTAMP,
    'Sistem (Seed Eksisting)'
FROM existing_rt_rw e
JOIN "wilayah_rw" w ON w."kode_rw" = e.kode_rw
ON CONFLICT ("kode_rw", "kode_rt") DO NOTHING;
