-- §13 — Tabel log_aktivitas
-- Rekam jejak seluruh aktivitas pada sistem.

-- §13.2 — Enum kategori_aktivitas; kunci utama filter Choice Chips frontend.
CREATE TYPE "kategori_aktivitas" AS ENUM ('Autentikasi', 'Data Warga', 'Sistem');

-- §13.3 — Enum jenis_ikon_status; menentukan warna outline icon.
--   Success = Hijau Daun Segar, Info = Biru, Warning = Kuning, Danger = Merah.
CREATE TYPE "jenis_ikon_status" AS ENUM ('Success', 'Info', 'Warning', 'Danger');

-- §13.1 — Tabel utama log_aktivitas.
--   id bertipe BIGINT untuk mengantisipasi penumpukan puluhan ribu baris log
--   sebelum siklus pembersihan.
CREATE TABLE "log_aktivitas" (
    -- §13.1 — BIGINT, Auto Increment, NOT NULL, Primary Key.
    "id"                     BIGSERIAL    NOT NULL,

    -- §13.2 — Kategori aktivitas; NOT NULL.
    "kategori_aktivitas"     "kategori_aktivitas" NOT NULL,

    -- §13.3 — Jenis ikon/warna status; NOT NULL.
    "jenis_ikon_status"      "jenis_ikon_status"  NOT NULL,

    -- §13.4 — Snapshot/salinan mati nama kader atau Bidan yang melakukan
    --         aktivitas; NOT NULL.
    --         Sumber identitas aktor: referensi kader.id atau bidan.id yang
    --         ditetapkan pada sesi kerja dan diverifikasi backend. Bukan
    --         input bebas pengguna. Untuk akun shared tanpa identitas individu,
    --         log merepresentasikan aktor sebagai akun/modul shared.
    "nama_aktor_snapshot"    VARCHAR(100) NOT NULL,

    -- §13.5 — Snapshot jabatan/modul aktor saat aktivitas dilakukan; NOT NULL.
    --         Contoh: "Meja Pendaftaran", "Bidan".
    "jabatan_aktor_snapshot" VARCHAR(50)  NOT NULL,

    -- §13.6 — Payload narasi/deskripsi singkat aktivitas; NOT NULL.
    --         Contoh: "Meja pendaftaran mengubah Status Medis".
    "deskripsi_aktivitas"    TEXT         NOT NULL,

    -- §13.7 — Timestamp eksak aktivitas; default CURRENT_TIMESTAMP.
    --         Dasar pengurutan infinite scroll (terbaru → terlama).
    --         Acuan utama pembersihan otomatis retensi 2 tahun.
    "waktu_aktivitas"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "log_aktivitas_pkey" PRIMARY KEY ("id")
);

-- Indeks untuk pengurutan infinite scroll (terbaru → terlama) per §13.7.
CREATE INDEX "log_aktivitas_waktu_aktivitas_idx"
    ON "log_aktivitas" ("waktu_aktivitas" DESC);

-- Indeks komposit untuk filter Choice Chips per kategori + pengurutan waktu per §13.2.
CREATE INDEX "log_aktivitas_kategori_aktivitas_waktu_aktivitas_idx"
    ON "log_aktivitas" ("kategori_aktivitas", "waktu_aktivitas" DESC);
