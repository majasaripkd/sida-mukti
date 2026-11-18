-- CreateEnum
CREATE TYPE "hari_operasional" AS ENUM ('Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu');

-- CreateTable
CREATE TABLE "jadwal_posyandu" (
    "id" SERIAL NOT NULL,
    "hari" "hari_operasional" NOT NULL,
    "tanggal" DATE NOT NULL,
    "jam_buka" TIME NOT NULL,
    "jam_tutup" TIME NOT NULL,
    "rw" VARCHAR(10) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "jadwal_posyandu_pkey" PRIMARY KEY ("id")
);
