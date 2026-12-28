-- Additive non-destructive migration: add riwayat_bidan archive table and indexes.
-- Does not alter, drop, rename, change data types, or modify any existing table, trigger, or row.

CREATE TABLE IF NOT EXISTS "riwayat_bidan" (
    "id"                       SERIAL          NOT NULL,
    "nik"                      VARCHAR(16)     NOT NULL,
    "nama_bidan"               VARCHAR(100)    NOT NULL,
    "tanggal_lahir"            DATE            NOT NULL,
    "alamat"                   VARCHAR(255)    NOT NULL,
    "rt_rw"                    VARCHAR(10)     NOT NULL,
    "no_hp"                    VARCHAR(15)     NOT NULL,
    "email"                    VARCHAR(150)    NOT NULL,
    "foto_profil"              VARCHAR(255),
    "tanggal_mulai"            DATE,
    "tanggal_selesai"          DATE            NOT NULL,
    "alasan_pergantian"        VARCHAR(255),
    "diarsipkan_oleh_snapshot" VARCHAR(100)    NOT NULL,
    "diarsipkan_pada"          TIMESTAMP(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "riwayat_bidan_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "riwayat_bidan_diarsipkan_pada_idx" ON "riwayat_bidan"("diarsipkan_pada" DESC);
CREATE INDEX IF NOT EXISTS "riwayat_bidan_tanggal_selesai_idx" ON "riwayat_bidan"("tanggal_selesai" DESC);
CREATE INDEX IF NOT EXISTS "riwayat_bidan_nik_idx" ON "riwayat_bidan"("nik");
CREATE INDEX IF NOT EXISTS "riwayat_bidan_foto_profil_idx" ON "riwayat_bidan"("foto_profil");
