-- Current operational queue state is intentionally separate from report-period
-- snapshots. Synchronization only reads these current-state records.

CREATE TYPE "kategori_pelayanan_skrining" AS ENUM ('KLUSTER_2', 'KLUSTER_3');

CREATE TYPE "status_antrean" AS ENUM (
  'MENUNGGU',
  'DIPANGGIL',
  'SEDANG_DIPERIKSA',
  'SELESAI',
  'DILEWATI'
);

CREATE TYPE "jenis_event_antrean" AS ENUM (
  'DIBUAT',
  'DIPANGGIL',
  'DIPANGGIL_ULANG',
  'STATUS_BERUBAH',
  'SELESAI',
  'DILEWATI',
  'RESET_HARIAN'
);

CREATE TYPE "display_scope" AS ENUM (
  'KLUSTER_2',
  'KLUSTER_3',
  'KLUSTER_2_AND_3'
);

CREATE TYPE "status_display" AS ENUM (
  'PAIRING',
  'CONNECTED',
  'DISCONNECTED',
  'EXPIRED'
);

CREATE TABLE "antrean" (
  "id" TEXT NOT NULL,
  "nomor_antrean" INTEGER NOT NULL,
  "kategori" "kategori_pelayanan_skrining" NOT NULL,
  "status" "status_antrean" NOT NULL DEFAULT 'MENUNGGU',
  "tanggal_operasional" DATE NOT NULL,
  "dipanggil_pada" TIMESTAMP(3),
  "versi_sinkronisasi" BIGINT NOT NULL DEFAULT 0,
  "dibuat_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "diperbarui_pada" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "antrean_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "status_sinkronisasi_antrean" (
  "id" TEXT NOT NULL,
  "tanggal_operasional" DATE,
  "versi" BIGINT NOT NULL DEFAULT 0,
  "diperbarui_pada" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "status_sinkronisasi_antrean_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "event_sinkronisasi_antrean" (
  "id" TEXT NOT NULL,
  "antrean_id" TEXT,
  "kategori" "kategori_pelayanan_skrining",
  "jenis" "jenis_event_antrean" NOT NULL,
  "versi" BIGINT NOT NULL,
  "terjadi_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "event_sinkronisasi_antrean_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sesi_public_display" (
  "id" TEXT NOT NULL,
  "credential_hash" TEXT,
  "scope" "display_scope" NOT NULL,
  "status" "status_display" NOT NULL DEFAULT 'PAIRING',
  "dipasangkan_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "berakhir_pada" TIMESTAMP(3) NOT NULL,
  "dicabut_pada" TIMESTAMP(3),
  "diperbarui_pada" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "sesi_public_display_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "antrean_tanggal_operasional_kategori_nomor_antrean_key"
  ON "antrean"("tanggal_operasional", "kategori", "nomor_antrean");

CREATE INDEX "antrean_tanggal_operasional_kategori_status_idx"
  ON "antrean"("tanggal_operasional", "kategori", "status");

CREATE UNIQUE INDEX "event_sinkronisasi_antrean_versi_key"
  ON "event_sinkronisasi_antrean"("versi");

CREATE INDEX "event_sinkronisasi_antrean_terjadi_pada_idx"
  ON "event_sinkronisasi_antrean"("terjadi_pada");

CREATE INDEX "sesi_public_display_status_berakhir_pada_idx"
  ON "sesi_public_display"("status", "berakhir_pada");

ALTER TABLE "event_sinkronisasi_antrean"
  ADD CONSTRAINT "event_sinkronisasi_antrean_antrean_id_fkey"
  FOREIGN KEY ("antrean_id") REFERENCES "antrean"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
