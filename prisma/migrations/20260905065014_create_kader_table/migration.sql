-- CreateEnum
CREATE TYPE "status_keaktifan_kader" AS ENUM ('Aktif', 'Nonaktif');

-- CreateEnum
CREATE TYPE "tugas_kader" AS ENUM ('Meja Pendaftaran', 'Meja Kluster 2', 'Meja Kluster 3', 'Pemeriksaan 1', 'Pemeriksaan 2', 'Status Cadangan');

-- CreateTable
CREATE TABLE "kader" (
    "id" SERIAL NOT NULL,
    "nik" VARCHAR(16) NOT NULL,
    "nama_kader" VARCHAR(100) NOT NULL,
    "tanggal_lahir" DATE NOT NULL,
    "rt_rw" VARCHAR(10) NOT NULL,
    "no_hp" VARCHAR(15),
    "jabatan" VARCHAR(15) NOT NULL,
    "foto_profil" VARCHAR(255),
    "status_keaktifan_kader" "status_keaktifan_kader" NOT NULL DEFAULT 'Aktif',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),

    CONSTRAINT "kader_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "riwayat_penugasan" (
    "id" SERIAL NOT NULL,
    "kader_id" INTEGER,
    "nama_kader_snapshot" VARCHAR(100) NOT NULL,
    "tugas" "tugas_kader" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "riwayat_penugasan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "kader_nik_key" ON "kader"("nik");

-- AddForeignKey
ALTER TABLE "riwayat_penugasan" ADD CONSTRAINT "riwayat_penugasan_kader_id_fkey" FOREIGN KEY ("kader_id") REFERENCES "kader"("id") ON DELETE SET NULL ON UPDATE CASCADE;
