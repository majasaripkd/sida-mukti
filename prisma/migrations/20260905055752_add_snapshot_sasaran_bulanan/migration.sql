-- DropIndex
DROP INDEX "master_warga_no_kk_idx";

-- DropIndex
DROP INDEX "master_warga_rt_rw_idx";

-- DropIndex
DROP INDEX "master_warga_status_keaktifan_idx";

-- AlterTable
ALTER TABLE "sesi_public_display" ALTER COLUMN "dipasangkan_pada" DROP DEFAULT;

-- CreateTable
CREATE TABLE "akun_modul" (
    "nama_modul" TEXT NOT NULL,
    "email_modul" TEXT NOT NULL,
    "password" TEXT NOT NULL,

    CONSTRAINT "akun_modul_pkey" PRIMARY KEY ("nama_modul")
);

-- CreateTable
CREATE TABLE "riwayat_pendaftaran" (
    "id" SERIAL NOT NULL,
    "warga_id" INTEGER NOT NULL,
    "waktu_daftar" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "riwayat_pendaftaran_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "siklus_reproduksi" (
    "id_sesi_kehamilan" UUID NOT NULL,
    "warga_id" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "tanggal_kunjungan_pertama" DATE,
    "usia_kehamilan_awal" SMALLINT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "siklus_reproduksi_pkey" PRIMARY KEY ("id_sesi_kehamilan")
);

-- CreateTable
CREATE TABLE "hasil_skrining" (
    "id" SERIAL NOT NULL,
    "riwayat_pendaftaran_id" INTEGER NOT NULL,
    "warga_id" INTEGER NOT NULL,
    "tanggal_kunjungan" DATE NOT NULL,
    "sesi_kehamilan_id" UUID,
    "kategori_form_skrining" VARCHAR(50) NOT NULL,
    "payload_jawaban" JSONB NOT NULL,
    "kesimpulan_rujukan" BOOLEAN NOT NULL,
    "indikator_tbc_positif" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hasil_skrining_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "snapshot_sasaran_bulanan" (
    "id" SERIAL NOT NULL,
    "warga_id" INTEGER NOT NULL,
    "bulan_tahun" DATE NOT NULL,
    "status_keaktifan_snapshot" "status_keaktifan_warga" NOT NULL,
    "sasaran_individu_snapshot" VARCHAR(20) NOT NULL,
    "status_medis_snapshot" "status_medis",
    "rt_rw_snapshot" VARCHAR(10) NOT NULL,
    "nama_snapshot" VARCHAR(100) NOT NULL,
    "jenis_kelamin_snapshot" "jenis_kelamin" NOT NULL,
    "tanggal_lahir_snapshot" DATE NOT NULL,
    "no_kk_snapshot" VARCHAR(16) NOT NULL,
    "nama_pasangan_snapshot" VARCHAR(100),
    "nama_ayah_snapshot" VARCHAR(100),
    "nama_ibu_snapshot" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "snapshot_sasaran_bulanan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "akun_modul_email_modul_key" ON "akun_modul"("email_modul");

-- CreateIndex
CREATE UNIQUE INDEX "hasil_skrining_warga_id_tanggal_kunjungan_kategori_form_skr_key" ON "hasil_skrining"("warga_id", "tanggal_kunjungan", "kategori_form_skrining");

-- CreateIndex
CREATE UNIQUE INDEX "snapshot_sasaran_bulanan_warga_id_bulan_tahun_key" ON "snapshot_sasaran_bulanan"("warga_id", "bulan_tahun");

-- AddForeignKey
ALTER TABLE "riwayat_pendaftaran" ADD CONSTRAINT "riwayat_pendaftaran_warga_id_fkey" FOREIGN KEY ("warga_id") REFERENCES "master_warga"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "siklus_reproduksi" ADD CONSTRAINT "siklus_reproduksi_warga_id_fkey" FOREIGN KEY ("warga_id") REFERENCES "master_warga"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hasil_skrining" ADD CONSTRAINT "hasil_skrining_riwayat_pendaftaran_id_fkey" FOREIGN KEY ("riwayat_pendaftaran_id") REFERENCES "riwayat_pendaftaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hasil_skrining" ADD CONSTRAINT "hasil_skrining_warga_id_fkey" FOREIGN KEY ("warga_id") REFERENCES "master_warga"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hasil_skrining" ADD CONSTRAINT "hasil_skrining_sesi_kehamilan_id_fkey" FOREIGN KEY ("sesi_kehamilan_id") REFERENCES "siklus_reproduksi"("id_sesi_kehamilan") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "snapshot_sasaran_bulanan" ADD CONSTRAINT "snapshot_sasaran_bulanan_warga_id_fkey" FOREIGN KEY ("warga_id") REFERENCES "master_warga"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "master_warga_nik_unique" RENAME TO "master_warga_nik_key";
