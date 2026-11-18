-- Migration: 20260905000000_add_master_warga
-- Implements: master_warga table per 02.md §1
-- Timezone canonical: Asia/Jakarta (WIB / UTC+7) — §17.1

-- Enum: jenis_kelamin
CREATE TYPE "jenis_kelamin" AS ENUM ('Laki-laki', 'Perempuan');

-- Enum: status_keluarga
CREATE TYPE "status_keluarga" AS ENUM (
  'Kepala Keluarga',
  'Istri',
  'Anak',
  'Lainnya'
);

-- Enum: status_pernikahan
CREATE TYPE "status_pernikahan" AS ENUM (
  'Belum Kawin',
  'Kawin',
  'Cerai Hidup',
  'Cerai Mati'
);

-- Enum: status_medis
-- Hanya berlaku untuk warga Perempuan usia < 60 tahun (§1.17).
-- Nilai tersimpan pada warga usia ≥ 60 diperlakukan sebagai non-aktif
-- tanpa mengubah snapshot historis.
CREATE TYPE "status_medis" AS ENUM (
  'Ibu Hamil',
  'Ibu Nifas',
  'Ibu Menyusui'
);

-- Enum: status_keaktifan_warga
CREATE TYPE "status_keaktifan_warga" AS ENUM (
  'Aktif',
  'Pindah',
  'Meninggal'
);

-- Sequence: nik_sementara_seq
-- Global, tidak di-reset berdasarkan tanggal/RW/jenis kelamin (§1.2).
-- Scope: seluruh NIK Sementara sistem. Max 99999999 (8 digit).
-- Ketika maxvalue tercapai, sistem WAJIB menolak pembentukan NIK Sementara baru.
CREATE SEQUENCE "nik_sementara_seq"
  START WITH 1
  INCREMENT BY 1
  MINVALUE 1
  MAXVALUE 99999999
  NO CYCLE;

-- Table: master_warga
-- PENTING: usia, usia_bulan, sasaran_individu adalah Derived Attributes
-- dan TIDAK disimpan sebagai kolom fisik (§1.6, §1.7, §1.16).
-- no_kk: TIDAK UNIQUE — satu KK dapat digunakan beberapa warga (§1.8).
-- tanggal_meninggal: TIMESTAMP (bukan DATE) — snapshot pengunci usia (§1.19).
-- Relasi antar-tabel menggunakan id (INT), bukan nik (§1.2, §16.1).
CREATE TABLE "master_warga" (
  "id"                     SERIAL                    NOT NULL,
  "nik"                    VARCHAR(16)               NOT NULL,
  "nama"                   VARCHAR(100)              NOT NULL,
  "jenis_kelamin"          "jenis_kelamin"           NOT NULL,
  "tanggal_lahir"          DATE                      NOT NULL,
  "no_kk"                  VARCHAR(16)               NOT NULL,
  "status_keluarga"        "status_keluarga"         NOT NULL,
  "status_pernikahan"      "status_pernikahan"       NOT NULL,
  "nama_pasangan"          VARCHAR(100),
  "nama_ayah"              VARCHAR(100),
  "nama_ibu"               VARCHAR(100),
  "rt_rw"                  VARCHAR(10)               NOT NULL,
  "no_hp"                  VARCHAR(15),
  "status_medis"           "status_medis",
  "status_keaktifan_warga" "status_keaktifan_warga"  NOT NULL DEFAULT 'Aktif',
  "tanggal_meninggal"      TIMESTAMP(3),
  "created_at"             TIMESTAMP(3)              NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"             TIMESTAMP(3),

  CONSTRAINT "master_warga_pkey"       PRIMARY KEY ("id"),
  CONSTRAINT "master_warga_nik_unique" UNIQUE ("nik")
);

-- Index pendukung query berdasarkan no_kk (pengelompokan rumah tangga)
CREATE INDEX "master_warga_no_kk_idx" ON "master_warga" ("no_kk");

-- Index pendukung filter berdasarkan RT/RW
CREATE INDEX "master_warga_rt_rw_idx" ON "master_warga" ("rt_rw");

-- Index pendukung filter berdasarkan status keaktifan
CREATE INDEX "master_warga_status_keaktifan_idx" ON "master_warga" ("status_keaktifan_warga");
