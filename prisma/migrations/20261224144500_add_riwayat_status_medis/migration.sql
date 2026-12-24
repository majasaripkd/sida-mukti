-- Additive non-destructive migration: create riwayat_status_medis table for tracking medical status changes per citizen
CREATE TABLE IF NOT EXISTS "riwayat_status_medis" (
    "id" SERIAL NOT NULL,
    "warga_id" INTEGER NOT NULL,
    "status_medis_lama" "status_medis",
    "status_medis_baru" "status_medis",
    "diubah_oleh_modul" VARCHAR(50) NOT NULL,
    "nama_aktor_snapshot" VARCHAR(100) NOT NULL,
    "diperbarui_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "riwayat_status_medis_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "riwayat_status_medis_warga_id_fkey" FOREIGN KEY ("warga_id") REFERENCES "master_warga"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "riwayat_status_medis_warga_id_diperbarui_pada_idx"
    ON "riwayat_status_medis"("warga_id", "diperbarui_pada" DESC);
