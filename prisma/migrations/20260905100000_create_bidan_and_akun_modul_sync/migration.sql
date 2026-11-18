-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: create_bidan_and_akun_modul_sync
--
-- Changes:
--   1. Alter `akun_modul`: drop old PK (nama_modul), add serial PK `id`,
--      add `updated_at`, tighten column types, add UNIQUE on `nama_modul`.
--
--   2. Create `bidan` table with all columns per spec §8.
--
--   3. Install bidirectional email-sync triggers (§9.3):
--      - sync_bidan_email_to_akun_modul  (fires on UPDATE of bidan.email)
--      - sync_akun_modul_email_to_bidan  (fires on UPDATE of akun_modul.email_modul)
--      Anti-recursion guards: each trigger only fires when the value actually
--      changed (NEW.x <> OLD.x), so the pair cannot loop.
--      Both triggers run AFTER UPDATE in the same transaction, ensuring
--      atomicity and preventing Unique Constraint violations from concurrent
--      modification.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Step 1: Alter akun_modul ─────────────────────────────────────────────────

-- Drop old primary key (nama_modul was the PK)
ALTER TABLE "akun_modul" DROP CONSTRAINT "akun_modul_pkey";

-- Add serial PK column and updated_at; tighten column types
ALTER TABLE "akun_modul"
  ADD COLUMN "id"         SERIAL        NOT NULL,
  ADD COLUMN "updated_at" TIMESTAMP(3),
  ALTER COLUMN "nama_modul"  SET DATA TYPE VARCHAR(100),
  ALTER COLUMN "email_modul" SET DATA TYPE VARCHAR(150),
  ALTER COLUMN "password"    SET DATA TYPE VARCHAR(255);

-- Make the new `id` column the primary key
ALTER TABLE "akun_modul" ADD CONSTRAINT "akun_modul_pkey" PRIMARY KEY ("id");

-- Add UNIQUE constraint on nama_modul
-- (safe because the canonical seed data has four distinct values)
CREATE UNIQUE INDEX "akun_modul_nama_modul_key" ON "akun_modul"("nama_modul");

-- ── Step 2: Create bidan table ───────────────────────────────────────────────

CREATE TABLE "bidan" (
    "id"            SERIAL          NOT NULL,
    "nik"           VARCHAR(16)     NOT NULL,
    "nama_bidan"    VARCHAR(100)    NOT NULL,
    "tanggal_lahir" DATE            NOT NULL,
    "alamat"        VARCHAR(255)    NOT NULL,
    "rt_rw"         VARCHAR(10)     NOT NULL,
    "no_hp"         VARCHAR(15)     NOT NULL,
    "email"         VARCHAR(150)    NOT NULL,
    "foto_profil"   VARCHAR(255),
    "created_at"    TIMESTAMP(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMP(3),

    CONSTRAINT "bidan_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "bidan_nik_key"   ON "bidan"("nik");
CREATE UNIQUE INDEX "bidan_email_key" ON "bidan"("email");

-- ── Step 3: Bidirectional email-sync triggers (§9.3) ─────────────────────────
--
-- INVARIANT: tabel `bidan` wajib memiliki tepat satu record canonical Bidan
-- yang berpasangan dengan akun_modul WHERE nama_modul = 'Bidan'.
-- Trigger di bawah menjamin sinkronisasi dua arah berjalan dalam satu
-- Atomic Transaction dan tidak memicu infinite loop.

-- 3a. Function: bidan.email → akun_modul.email_modul (khusus nama_modul='Bidan')
CREATE OR REPLACE FUNCTION sync_bidan_email_to_akun_modul_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Anti-recursion guard: hanya lanjut jika email benar-benar berubah
  IF NEW.email IS NOT DISTINCT FROM OLD.email THEN
    RETURN NEW;
  END IF;

  -- Cek ketersediaan: pastikan email baru belum digunakan akun modul lain
  IF EXISTS (
    SELECT 1 FROM akun_modul
    WHERE email_modul = NEW.email
      AND nama_modul <> 'Bidan'
  ) THEN
    RAISE EXCEPTION
      'Email "%" sudah digunakan oleh akun modul lain. Sinkronisasi bidan → akun_modul dibatalkan.',
      NEW.email
      USING ERRCODE = 'unique_violation';
  END IF;

  -- Perbarui email_modul pada akun_modul bernama 'Bidan'
  UPDATE akun_modul
  SET email_modul = NEW.email
  WHERE nama_modul = 'Bidan'
    AND email_modul IS DISTINCT FROM NEW.email;

  RETURN NEW;
END;
$$;

CREATE TRIGGER sync_bidan_email_to_akun_modul
  AFTER UPDATE OF email ON bidan
  FOR EACH ROW
  EXECUTE FUNCTION sync_bidan_email_to_akun_modul_fn();

-- 3b. Function: akun_modul.email_modul → bidan.email (khusus nama_modul='Bidan')
CREATE OR REPLACE FUNCTION sync_akun_modul_email_to_bidan_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Hanya berlaku untuk akun Bidan
  IF NEW.nama_modul <> 'Bidan' THEN
    RETURN NEW;
  END IF;

  -- Anti-recursion guard: hanya lanjut jika email_modul benar-benar berubah
  IF NEW.email_modul IS NOT DISTINCT FROM OLD.email_modul THEN
    RETURN NEW;
  END IF;

  -- Perbarui email pada tabel bidan (canonical Bidan record)
  UPDATE bidan
  SET email = NEW.email_modul
  WHERE email IS DISTINCT FROM NEW.email_modul;

  RETURN NEW;
END;
$$;

CREATE TRIGGER sync_akun_modul_email_to_bidan
  AFTER UPDATE OF email_modul ON akun_modul
  FOR EACH ROW
  EXECUTE FUNCTION sync_akun_modul_email_to_bidan_fn();
