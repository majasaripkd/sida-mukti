-- §11 — Tabel public_display
-- Menyimpan identitas, konfigurasi, status izin, dan credential/session
-- Public Queue Display. TIDAK menyimpan salinan state antrean.
--
-- §11.4: status_display (Aktif/Tidak Aktif) adalah status izin/konfigurasi
-- dan wajib diperlakukan sebagai state yang berbeda dari state koneksi/session
-- (PAIRING, CONNECTED, DISCONNECTED, EXPIRED yang berada di sesi_public_display).
--
-- §11.7.1: session_paired_at adalah SATU-SATUNYA acuan masa berlaku session 24 jam.
-- Pairing ulang menggantikan session_token_hash dan session_paired_at existing.

-- Enum status izin/konfigurasi Public Queue Display (§11.4).
-- Terpisah dari enum status_display yang digunakan sesi_public_display.
CREATE TYPE "status_izin_display" AS ENUM ('Aktif', 'Tidak Aktif');

-- Tabel public_display (§11)
CREATE TABLE "public_display" (
  -- §11.1 — UUID PK, di-generate sistem, BUKAN dari akun kader/modul.
  "id"                 UUID          NOT NULL DEFAULT gen_random_uuid(),

  -- §11.2 — Identitas publik/teknis perangkat; UNIQUE.
  "display_id"         VARCHAR(50)   NOT NULL,

  -- §11.3 — Label/nama perangkat agar dapat dibedakan secara operasional.
  "nama_display"       VARCHAR(100)  NOT NULL,

  -- §11.4 — Status izin/konfigurasi display; default Aktif.
  --         Display dengan status 'Tidak Aktif' wajib ditolak oleh backend.
  "status_display"     "status_izin_display" NOT NULL DEFAULT 'Aktif',

  -- §11.5 — Cakupan Kartu Rincian Antrean yang boleh diterima display.
  --         Backend wajib menerapkan ini sebagai pembatas akses data.
  "display_scope"      "display_scope" NOT NULL,

  -- §11.6 — Hash credential display; plaintext DILARANG disimpan.
  "credential_hash"    VARCHAR(255)  NOT NULL,

  -- §11.7 — Hash token/session credential aktif; NULL bila tidak ada session.
  --         Token asli DILARANG disimpan dalam bentuk plaintext.
  "session_token_hash" VARCHAR(255),

  -- §11.7.1 — Acuan SATU-SATUNYA masa berlaku session 24 jam.
  --            NULL bila tidak ada session aktif.
  --            created_at, last_seen_at, updated_at DILARANG sebagai pengganti.
  "session_paired_at"  TIMESTAMP(3),

  -- §11.8 — Waktu pertama kali display didaftarkan ke sistem; NOT NULL.
  "created_at"         TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,

  -- §11.9 — Waktu terakhir display berhasil berkomunikasi dengan backend.
  --         BUKAN sumber kebenaran state antrean.
  "last_seen_at"       TIMESTAMP(3),

  -- §11.10 — Waktu terakhir konfigurasi display diperbarui (nama, status,
  --          scope, credential/session).
  "updated_at"         TIMESTAMP(3),

  CONSTRAINT "public_display_pkey" PRIMARY KEY ("id")
);

-- §11.2 — UNIQUE constraint pada display_id.
CREATE UNIQUE INDEX "public_display_display_id_key"
  ON "public_display"("display_id");
