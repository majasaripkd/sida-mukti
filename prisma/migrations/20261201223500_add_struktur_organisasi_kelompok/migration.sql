-- Additive migration: Companion table for storing organization groups (PKD & FKD) including empty groups and display order
CREATE TABLE IF NOT EXISTS "struktur_organisasi_kelompok" (
    "id" SERIAL NOT NULL,
    "kategori_organisasi" VARCHAR(20) NOT NULL,
    "kelompok_pokja" VARCHAR(100) NOT NULL,
    "urutan_kelompok" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),

    CONSTRAINT "struktur_organisasi_kelompok_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "struktur_organisasi_kelompok_kategori_kelompok_key"
    ON "struktur_organisasi_kelompok"("kategori_organisasi", "kelompok_pokja");
