-- Additive non-destructive migration: create aturan_status_usia and riwayat_aturan_status_usia tables
CREATE TABLE IF NOT EXISTS "aturan_status_usia" (
    "id" SERIAL NOT NULL,
    "kode" VARCHAR(20) NOT NULL,
    "urutan" SMALLINT NOT NULL,
    "nama" VARCHAR(50) NOT NULL,
    "satuan" VARCHAR(10) NOT NULL,
    "batas_bawah" SMALLINT NOT NULL,
    "batas_atas" SMALLINT,
    "kelompok_form" VARCHAR(30) NOT NULL,
    "kluster" VARCHAR(5) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" VARCHAR(100),

    CONSTRAINT "aturan_status_usia_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "aturan_status_usia_kode_key"
    ON "aturan_status_usia"("kode");

CREATE UNIQUE INDEX IF NOT EXISTS "aturan_status_usia_urutan_key"
    ON "aturan_status_usia"("urutan");

CREATE TABLE IF NOT EXISTS "riwayat_aturan_status_usia" (
    "id" SERIAL NOT NULL,
    "aturan_snapshot_lama" JSONB NOT NULL,
    "aturan_snapshot_baru" JSONB NOT NULL,
    "ringkasan_perubahan" TEXT NOT NULL,
    "jumlah_warga_dampak" INTEGER NOT NULL DEFAULT 0,
    "diubah_oleh_modul" VARCHAR(50) NOT NULL,
    "nama_aktor_snapshot" VARCHAR(100) NOT NULL,
    "diperbarui_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "riwayat_aturan_status_usia_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "riwayat_aturan_status_usia_diperbarui_pada_idx"
    ON "riwayat_aturan_status_usia"("diperbarui_pada" DESC);

-- Idempotent seed: 7 canonical age-based target rules (Posyandu ILP defaults)
INSERT INTO "aturan_status_usia" (
    "kode", "urutan", "nama", "satuan", "batas_bawah", "batas_atas", "kelompok_form", "kluster", "updated_at", "updated_by"
) VALUES
    ('Bayi',   1, 'Bayi',   'bulan', 0,  11, 'K2_BAYI_BALITA_APRAS', 'K2', CURRENT_TIMESTAMP, 'Sistem (Default ILP)'),
    ('Balita', 2, 'Balita', 'bulan', 12, 59, 'K2_BAYI_BALITA_APRAS', 'K2', CURRENT_TIMESTAMP, 'Sistem (Default ILP)'),
    ('Apras',  3, 'Apras',  'bulan', 60, 71, 'K2_BAYI_BALITA_APRAS', 'K2', CURRENT_TIMESTAMP, 'Sistem (Default ILP)'),
    ('Anak',   4, 'Anak',   'tahun', 6,  9,  'K2_ANAK_REMAJA',       'K2', CURRENT_TIMESTAMP, 'Sistem (Default ILP)'),
    ('Remaja', 5, 'Remaja', 'tahun', 10, 17, 'K2_ANAK_REMAJA',       'K2', CURRENT_TIMESTAMP, 'Sistem (Default ILP)'),
    ('Dewasa', 6, 'Dewasa', 'tahun', 18, 59, 'K3_DEWASA_LANSIA',     'K3', CURRENT_TIMESTAMP, 'Sistem (Default ILP)'),
    ('Lansia', 7, 'Lansia', 'tahun', 60, NULL, 'K3_DEWASA_LANSIA',   'K3', CURRENT_TIMESTAMP, 'Sistem (Default ILP)')
ON CONFLICT ("kode") DO NOTHING;
