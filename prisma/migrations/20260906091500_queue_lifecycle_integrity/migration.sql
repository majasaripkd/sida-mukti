-- Queue number allocation is separate from a confirmed queue. This preserves a
-- number allocated for a receipt popup even when the browser closes early.

CREATE TABLE "counter_nomor_antrean" (
  "tanggal_operasional" DATE NOT NULL,
  "kategori" "kategori_pelayanan_skrining" NOT NULL,
  "nomor_terakhir" INTEGER NOT NULL,
  "diperbarui_pada" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "counter_nomor_antrean_pkey"
    PRIMARY KEY ("tanggal_operasional", "kategori")
);

CREATE TABLE "alokasi_nomor_antrean" (
  "id" TEXT NOT NULL,
  "warga_id" INTEGER NOT NULL,
  "kategori" "kategori_pelayanan_skrining" NOT NULL,
  "tanggal_operasional" DATE NOT NULL,
  "nomor_antrean" INTEGER NOT NULL,
  "idempotency_key" VARCHAR(100) NOT NULL,
  "riwayat_pendaftaran_id" INTEGER,
  "dibuat_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dikonfirmasi_pada" TIMESTAMP(3),
  CONSTRAINT "alokasi_nomor_antrean_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "antrean"
  ADD COLUMN "riwayat_pendaftaran_id" INTEGER;

CREATE UNIQUE INDEX "alokasi_nomor_antrean_idempotency_key_key"
  ON "alokasi_nomor_antrean"("idempotency_key");
CREATE UNIQUE INDEX "alokasi_nomor_antrean_riwayat_pendaftaran_id_key"
  ON "alokasi_nomor_antrean"("riwayat_pendaftaran_id");
CREATE UNIQUE INDEX "alokasi_nomor_antrean_tanggal_operasional_kategori_nomor_antrean_key"
  ON "alokasi_nomor_antrean"("tanggal_operasional", "kategori", "nomor_antrean");
CREATE INDEX "alokasi_nomor_antrean_warga_id_tanggal_operasional_idx"
  ON "alokasi_nomor_antrean"("warga_id", "tanggal_operasional");
CREATE UNIQUE INDEX "antrean_riwayat_pendaftaran_id_key"
  ON "antrean"("riwayat_pendaftaran_id");

ALTER TABLE "alokasi_nomor_antrean"
  ADD CONSTRAINT "alokasi_nomor_antrean_warga_id_fkey"
  FOREIGN KEY ("warga_id") REFERENCES "master_warga"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "alokasi_nomor_antrean"
  ADD CONSTRAINT "alokasi_nomor_antrean_riwayat_pendaftaran_id_fkey"
  FOREIGN KEY ("riwayat_pendaftaran_id") REFERENCES "riwayat_pendaftaran"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "antrean"
  ADD CONSTRAINT "antrean_riwayat_pendaftaran_id_fkey"
  FOREIGN KEY ("riwayat_pendaftaran_id") REFERENCES "riwayat_pendaftaran"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Final concurrency guard: a category/date cannot have two active queues.
CREATE UNIQUE INDEX "antrean_satu_aktif_per_kategori_hari"
  ON "antrean"("tanggal_operasional", "kategori")
  WHERE "status" IN ('DIPANGGIL', 'SEDANG_DIPERIKSA');