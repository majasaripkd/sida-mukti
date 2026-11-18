-- §14 — TABEL layanan_kesehatan
-- §15 — TABEL dokumentasi_beranda

-- ─── Enum: kategori_layanan (§14.2) ──────────────────────────────────────────
-- Pengunci baris untuk 4 fokus utama Posyandu.
-- UNIQUE constraint di level kolom mencegah duplikasi.
CREATE TYPE "kategori_layanan" AS ENUM (
    'Kesehatan Ibu & Anak',
    'Layanan Imunisasi Dasar',
    'Skrining Kesehatan Usia Produktif',
    'Kesehatan Lansia'
);

-- ─── Tabel layanan_kesehatan (§14) ───────────────────────────────────────────
--
-- §14.1 id: INT, Auto Increment, NOT NULL, Primary Key.
-- §14.2 kategori_layanan: ENUM, NOT NULL, UNIQUE. Pengunci baris 4 fokus utama.
-- §14.3 judul_layanan: VARCHAR(50), NOT NULL. Maks 50 karakter.
-- §14.4 deskripsi_layanan: VARCHAR(500), NOT NULL. Maks 500 karakter.
-- §14.5 updated_at: TIMESTAMP, NULL. Melacak kapan teks disunting.
--
-- Initial setup wajib memastikan tepat satu record untuk masing-masing dari
-- empat nilai kategori_layanan canonical; dilakukan melalui prisma/seed.ts (§14.2).
CREATE TABLE "layanan_kesehatan" (
    -- §14.1 — INT, Auto Increment, NOT NULL, Primary Key.
    "id"                SERIAL          NOT NULL,

    -- §14.2 — ENUM, NOT NULL, UNIQUE. Pengunci baris 4 fokus utama Posyandu.
    "kategori_layanan"  "kategori_layanan" NOT NULL,

    -- §14.3 — VARCHAR(50), NOT NULL. Batas maksimal 50 karakter.
    "judul_layanan"     VARCHAR(50)     NOT NULL,

    -- §14.4 — VARCHAR(500), NOT NULL. Batas maksimal 500 karakter.
    "deskripsi_layanan" VARCHAR(500)    NOT NULL,

    -- §14.5 — TIMESTAMP, NULL. Melacak kapan terakhir kali teks disunting.
    "updated_at"        TIMESTAMP(3),

    CONSTRAINT "layanan_kesehatan_pkey" PRIMARY KEY ("id")
);

-- §14.2 — UNIQUE constraint pada kategori_layanan sebagai pengunci baris.
CREATE UNIQUE INDEX "layanan_kesehatan_kategori_layanan_key"
    ON "layanan_kesehatan" ("kategori_layanan");

-- ─── Tabel dokumentasi_beranda (§15) ─────────────────────────────────────────
--
-- §15.1 id: INT, Auto Increment, NOT NULL, Primary Key.
-- §15.2 slot_urutan: SMALLINT, NOT NULL, UNIQUE. Nilai hanya 1, 2, 3.
-- §15.3 foto_path: VARCHAR(255), NOT NULL. Path file atau tautan foto.
-- §15.4 updated_at: TIMESTAMP, NULL. Melacak kapan slot foto diperbarui.
--
-- Initial setup wajib memastikan tepat satu record untuk slot_urutan 1, 2, 3
-- melalui prisma/seed.ts (§15.2).
CREATE TABLE "dokumentasi_beranda" (
    -- §15.1 — INT, Auto Increment, NOT NULL, Primary Key.
    "id"          SERIAL      NOT NULL,

    -- §15.2 — SMALLINT, NOT NULL, UNIQUE. Nilai hanya 1, 2, 3.
    "slot_urutan" SMALLINT    NOT NULL,

    -- §15.3 — VARCHAR(255), NOT NULL.
    "foto_path"   VARCHAR(255) NOT NULL,

    -- §15.4 — TIMESTAMP, NULL.
    "updated_at"  TIMESTAMP(3),

    CONSTRAINT "dokumentasi_beranda_pkey" PRIMARY KEY ("id")
);

-- §15.2 — UNIQUE constraint pada slot_urutan.
CREATE UNIQUE INDEX "dokumentasi_beranda_slot_urutan_key"
    ON "dokumentasi_beranda" ("slot_urutan");
