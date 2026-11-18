-- Migration: Add missing tables (struktur_organisasi, notifikasi, push_subscription) and riwayat_pendaftaran missing columns

-- 1. Create enum status_antrean if not exists, and ensure all values exist
DO $$ BEGIN
    CREATE TYPE "status_antrean" AS ENUM ('Menunggu', 'Dipanggil', 'Sedang Diperiksa', 'Selesai', 'Dilewati');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TYPE "status_antrean" ADD VALUE IF NOT EXISTS 'Menunggu';
    ALTER TYPE "status_antrean" ADD VALUE IF NOT EXISTS 'Dipanggil';
    ALTER TYPE "status_antrean" ADD VALUE IF NOT EXISTS 'Sedang Diperiksa';
    ALTER TYPE "status_antrean" ADD VALUE IF NOT EXISTS 'Selesai';
    ALTER TYPE "status_antrean" ADD VALUE IF NOT EXISTS 'Dilewati';
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 2. Create Table: struktur_organisasi
CREATE TABLE IF NOT EXISTS "struktur_organisasi" (
    "id" SERIAL NOT NULL,
    "kategori_organisasi" VARCHAR(20) NOT NULL,
    "kelompok_pokja" VARCHAR(100) NOT NULL,
    "nama_anggota" VARCHAR(100) NOT NULL,
    "jabatan" VARCHAR(50) NOT NULL,
    "is_bidan" BOOLEAN NOT NULL DEFAULT false,
    "urutan_tampil" INTEGER NOT NULL DEFAULT 1,
    "foto_profil" VARCHAR(255),
    "nik" VARCHAR(16),
    "no_hp" VARCHAR(15),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),

    CONSTRAINT "struktur_organisasi_pkey" PRIMARY KEY ("id")
);

-- 3. Create Table: notifikasi
CREATE TABLE IF NOT EXISTS "notifikasi" (
    "id" SERIAL NOT NULL,
    "isi_notifikasi" TEXT NOT NULL,
    "akun_modul_id" INTEGER NOT NULL,
    "status_baca" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifikasi_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'notifikasi_akun_modul_id_fkey'
    ) THEN
        ALTER TABLE "notifikasi" ADD CONSTRAINT "notifikasi_akun_modul_id_fkey"
            FOREIGN KEY ("akun_modul_id") REFERENCES "akun_modul"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

-- 4. Create Table: push_subscription
CREATE TABLE IF NOT EXISTS "push_subscription" (
    "id" TEXT NOT NULL,
    "akun_modul_id" INTEGER NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_subscription_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "push_subscription_endpoint_key" ON "push_subscription"("endpoint");

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'push_subscription_akun_modul_id_fkey'
    ) THEN
        ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_akun_modul_id_fkey"
            FOREIGN KEY ("akun_modul_id") REFERENCES "akun_modul"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- 5. Add 10 missing columns to riwayat_pendaftaran
ALTER TABLE "riwayat_pendaftaran"
    ADD COLUMN IF NOT EXISTS "nomor_antrean" VARCHAR(10),
    ADD COLUMN IF NOT EXISTS "rt_rw_saat_daftar" VARCHAR(10),
    ADD COLUMN IF NOT EXISTS "sasaran_saat_daftar" VARCHAR(20),
    ADD COLUMN IF NOT EXISTS "status_antrean" "status_antrean" NOT NULL DEFAULT 'Menunggu',
    ADD COLUMN IF NOT EXISTS "tanggal_pendaftaran" DATE NOT NULL DEFAULT CURRENT_DATE,
    ADD COLUMN IF NOT EXISTS "waktu_dipanggil" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "waktu_diperiksa" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "waktu_selesai" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "waktu_dilewati" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "waktu_panggil_ulang" TIMESTAMP(3);

