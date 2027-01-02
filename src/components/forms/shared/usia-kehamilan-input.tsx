/**
 * UsiaKehamilanInput — Scope 19 & 22
 *
 * Komponen shared untuk input dan kalkulasi Usia Kehamilan pada Form Ibu Hamil.
 *
 * Perilaku utama:
 *
 * === Kunjungan Pertama (isKunjunganPertama = true) ===
 *   - Field "Usia Kehamilan" diinput manual dalam satuan minggu (§19.1).
 *   - Field "Tanggal Kunjungan Pertama" diinput manual.
 *   - Kedua field wajib diisi dan menjadi referensi perhitungan kunjungan berikutnya.
 *
 * === Kunjungan Berikutnya (isKunjunganPertama = false) ===
 *   - Field "Usia Kehamilan" berstatus read-only; nilainya dihitung otomatis (§19.2, §19.3):
 *       usiaKehamilanSaatIni = usiaKehamilanAwal + Math.floor(selisih_hari / 7)
 *   - Field "Tanggal Kunjungan Pertama" berstatus read-only secara default.
 *
 * === Kondisi Error Kronologi (§22.1-22.4) ===
 *   - Jika tanggal_kunjungan_saat_ini < tanggal_kunjungan_pertama:
 *       1. Pesan error inline merah muncul di bawah field tanggal kunjungan saat ini.
 *       2. Field "Tanggal Kunjungan Pertama" otomatis di-unlock untuk koreksi.
 *       3. Field "Usia Kehamilan awal" otomatis di-unlock untuk koreksi (apabila diperlukan).
 *   - Saat nilai sudah valid (tidak ada error kronologi):
 *       1. Kedua field dikunci kembali secara otomatis (§22.4).
 *       2. Usia kehamilan dihitung ulang berdasarkan nilai yang telah dikoreksi.
 *   - Kader TIDAK diharuskan membatalkan proses atau berpindah ke Arsip K2 (§22.4).
 */

"use client";

import { useEffect, useState } from "react";
import { hitungUsiaKehamilanSaatIni } from "@/lib/kehamilan";
import { isKronologiError } from "@/lib/validations/kehamilan";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface UsiaKehamilanInputProps {
  /** True hanya untuk kunjungan pertama pada sesi kehamilan aktif (§19.1). */
  isKunjunganPertama: boolean;

  /**
   * Usia kehamilan awal (dalam minggu) yang diinput pada kunjungan pertama.
   * Required apabila isKunjunganPertama = false.
   */
  usiaKehamilanAwal?: number;

  /**
   * Tanggal kunjungan pertama pada sesi kehamilan aktif.
   * Required apabila isKunjunganPertama = false.
   */
  tanggalKunjunganPertama?: Date;

  /** Tanggal kunjungan saat ini (digunakan untuk kalkulasi selisih minggu). */
  tanggalKunjunganSaatIni: Date;

  /** Callback dipanggil ketika nilai kunjungan pertama berubah (hanya digunakan saat isKunjunganPertama = true). */
  onKunjunganPertamaChange?: (data: {
    usiaKehamilanAwal: number;
    tanggalKunjunganPertama: Date;
  }) => void;

  /** Callback dipanggil ketika terjadi atau teratasi error kronologi. */
  onKronologiErrorChange?: (hasError: boolean) => void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDateForInput(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function parseDateFromInput(value: string): Date | null {
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Komponen input Usia Kehamilan yang bersifat adaptif berdasarkan nomor kunjungan.
 * Mengimplementasikan seluruh ketentuan Scope 19 (kalkulasi) dan Scope 22 (koreksi kronologi).
 */
export function UsiaKehamilanInput({
  isKunjunganPertama,
  usiaKehamilanAwal: usiaAwalProp,
  tanggalKunjunganPertama: tanggalPertamaProp,
  tanggalKunjunganSaatIni,
  onKunjunganPertamaChange,
  onKronologiErrorChange,
}: Readonly<UsiaKehamilanInputProps>) {
  // ─── State untuk kunjungan pertama (input manual) ─────────────────────────
  const [usiaAwalDraft, setUsiaAwalDraft] = useState<string>(
    usiaAwalProp !== undefined ? String(usiaAwalProp) : "",
  );
  const [tanggalPertamaDraft, setTanggalPertamaDraft] = useState<string>(
    tanggalPertamaProp ? formatDateForInput(tanggalPertamaProp) : "",
  );

  // ─── State untuk kunjungan berikutnya (kalkulasi + error kronologi) ───────
  /**
   * usiaKehamilanAwal aktif — bisa berasal dari prop (normal) atau draft
   * setelah kader melakukan koreksi kronologi (§22.3).
   */
  const [usiaAwalKoreksi, setUsiaAwalKoreksi] = useState<number>(
    usiaAwalProp ?? 0,
  );
  const [tanggalPertamaKoreksi, setTanggalPertamaKoreksi] = useState<Date | null>(
    tanggalPertamaProp ?? null,
  );

  /**
   * Apakah terjadi error kronologi tanggal (§22.1).
   * Saat true → field koreksi di-unlock (§22.3).
   * Saat false → field koreksi dikunci kembali (§22.4).
   */
  const [hasKronologiError, setHasKronologiError] = useState(false);

  // Draft untuk field koreksi (saat unlock karena error kronologi)
  const [usiaAwalKoreksiDraft, setUsiaAwalKoreksiDraft] = useState<string>(
    String(usiaAwalProp ?? ""),
  );
  const [tanggalPertamaKoreksiDraft, setTanggalPertamaKoreksiDraft] =
    useState<string>(
      tanggalPertamaProp ? formatDateForInput(tanggalPertamaProp) : "",
    );

  // ─── Kalkulasi usia kehamilan saat ini (§19.3, §20.2) ────────────────────
  const usiaKehamilanSaatIni = (() => {
    if (isKunjunganPertama) return null; // kunjungan pertama tidak perlu kalkulasi
    if (!tanggalPertamaKoreksi) return null;
    return hitungUsiaKehamilanSaatIni(
      usiaAwalKoreksi,
      tanggalPertamaKoreksi,
      tanggalKunjunganSaatIni,
    );
  })();

  // ─── Deteksi error kronologi secara real-time (§22.1) ─────────────────────
  useEffect(() => {
    if (isKunjunganPertama) return;
    const hasError = isKronologiError(tanggalPertamaKoreksi, tanggalKunjunganSaatIni);
    setHasKronologiError(hasError);
    onKronologiErrorChange?.(hasError);
  }, [tanggalPertamaKoreksi, tanggalKunjunganSaatIni, isKunjunganPertama, onKronologiErrorChange]);

  // ─── Handler koreksi: terapkan nilai baru saat error kronologi ────────────
  function handleUsiaAwalKoreksiChange(value: string) {
    setUsiaAwalKoreksiDraft(value);
    const parsed = parseInt(value, 10);
    if (!isNaN(parsed) && parsed >= 1 && parsed <= 45) {
      setUsiaAwalKoreksi(parsed);
    }
  }

  function handleTanggalPertamaKoreksiChange(value: string) {
    setTanggalPertamaKoreksiDraft(value);
    const parsed = parseDateFromInput(value);
    if (parsed) {
      setTanggalPertamaKoreksi(parsed);
      // Cek langsung setelah perubahan; re-lock akan terjadi via useEffect
    }
  }

  // ─── Handler kunjungan pertama ────────────────────────────────────────────
  function handleUsiaAwalDraftChange(value: string) {
    setUsiaAwalDraft(value);
    const parsed = parseInt(value, 10);
    const tanggal = parseDateFromInput(tanggalPertamaDraft);
    if (!isNaN(parsed) && tanggal) {
      onKunjunganPertamaChange?.({ usiaKehamilanAwal: parsed, tanggalKunjunganPertama: tanggal });
    }
  }

  function handleTanggalPertamaDraftChange(value: string) {
    setTanggalPertamaDraft(value);
    const parsed = parseDateFromInput(value);
    const usia = parseInt(usiaAwalDraft, 10);
    if (parsed && !isNaN(usia)) {
      onKunjunganPertamaChange?.({ usiaKehamilanAwal: usia, tanggalKunjunganPertama: parsed });
    }
  }

  // ─── Render: Kunjungan Pertama ────────────────────────────────────────────
  if (isKunjunganPertama) {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        {/* Input Usia Kehamilan Awal — manual (§19.1) */}
        <label className="grid gap-1.5 text-sm font-semibold text-foreground">
          Usia Kehamilan Awal (minggu)
          <input
            type="number"
            id="usia-kehamilan-awal"
            className="flex h-8 w-full rounded-md border border-input bg-background px-2.5 py-1 text-xs shadow-sm transition-colors file:border-0 file:bg-transparent file:text-xs file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            min={1}
            max={45}
            value={usiaAwalDraft}
            onChange={(e) => handleUsiaAwalDraftChange(e.target.value)}
            placeholder="Contoh: 12"
          />
          <span className="text-[10px] text-muted-foreground italic">
            Diinput sekali pada kunjungan pertama sesi kehamilan ini.
          </span>
        </label>

        {/* Input Tanggal Kunjungan Pertama — manual (§19.1) */}
        <div className="grid gap-1.5 text-sm font-semibold text-foreground">
          <label htmlFor="tanggal-kunjungan-pertama">Tanggal Kunjungan Pertama</label>
          <DatepickerDMY
            id="tanggal-kunjungan-pertama"
            value={tanggalPertamaDraft}
            onChange={(val) => handleTanggalPertamaDraftChange(val)}
            placeholder="Pilih tanggal..."
            ariaLabel="Tanggal Kunjungan Pertama (tanggal/bulan/tahun)"
          />
        </div>
      </div>
    );
  }

  // ─── Render: Kunjungan Berikutnya ─────────────────────────────────────────
  //
  // Usia Kehamilan dihitung otomatis dan berstatus read-only secara default (§19.2).
  // Field Tanggal Kunjungan Pertama dan Usia Kehamilan Awal:
  //   - Berstatus read-only apabila tidak ada error kronologi (§19.2).
  //   - Di-unlock secara otomatis apabila terjadi error kronologi (§22.3).
  //   - Dikunci kembali secara otomatis setelah nilai valid (§22.4).
  return (
    <div className="grid gap-4">
      {/* Usia Kehamilan Hasil Kalkulasi — selalu read-only (§19.2) */}
      <label className="grid gap-1.5 text-sm font-semibold text-foreground">
        Usia Kehamilan Saat Ini (minggu)
        <input
          type="number"
          id="usia-kehamilan-saat-ini"
          className="flex h-8 w-full rounded-md border border-input bg-muted px-2.5 py-1 text-xs shadow-sm text-muted-foreground cursor-not-allowed"
          readOnly
          aria-readonly="true"
          value={usiaKehamilanSaatIni !== null ? usiaKehamilanSaatIni : ""}
          placeholder="Dihitung otomatis"
        />
        <span className="text-[10px] text-muted-foreground italic">
          Dihitung otomatis berdasarkan usia kehamilan awal dan tanggal kunjungan pertama.
        </span>
      </label>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Tanggal Kunjungan Pertama — read-only kecuali ada error kronologi (§22.3) */}
        <div className="grid gap-1.5">
          <label
            htmlFor="tanggal-kunjungan-pertama-lanjutan"
            className="text-sm font-semibold text-foreground"
          >
            Tanggal Kunjungan Pertama
          </label>
          <DatepickerDMY
            id="tanggal-kunjungan-pertama-lanjutan"
            value={
              hasKronologiError
                ? tanggalPertamaKoreksiDraft
                : tanggalPertamaProp
                  ? formatDateForInput(tanggalPertamaProp)
                  : ""
            }
            disabled={!hasKronologiError}
            hasError={hasKronologiError}
            onChange={(val) => {
              if (hasKronologiError) {
                handleTanggalPertamaKoreksiChange(val);
              }
            }}
            placeholder="Pilih tanggal..."
            ariaLabel="Tanggal Kunjungan Pertama (tanggal/bulan/tahun)"
          />
        </div>

        {/* Usia Kehamilan Awal — read-only kecuali ada error kronologi (§22.3) */}
        <div className="grid gap-1.5">
          <label
            htmlFor="usia-kehamilan-awal-lanjutan"
            className="text-sm font-semibold text-foreground"
          >
            Usia Kehamilan Awal (minggu)
          </label>
          <input
            type="number"
            id="usia-kehamilan-awal-lanjutan"
            className={[
              "flex h-8 w-full rounded-md border px-2.5 py-1 text-xs shadow-sm transition-colors",
              "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              hasKronologiError
                ? "border-destructive bg-background text-foreground focus-visible:ring-destructive"
                : "border-input bg-muted text-muted-foreground cursor-not-allowed",
            ].join(" ")}
            readOnly={!hasKronologiError}
            aria-readonly={!hasKronologiError}
            min={1}
            max={45}
            value={
              hasKronologiError
                ? usiaAwalKoreksiDraft
                : usiaAwalProp !== undefined
                  ? String(usiaAwalProp)
                  : ""
            }
            onChange={(e) => {
              if (hasKronologiError) {
                handleUsiaAwalKoreksiChange(e.target.value);
              }
            }}
          />
        </div>
      </div>

      {/* §22.2 — Pesan error inline (teks merah) apabila terjadi error kronologi */}
      {hasKronologiError ? (
        <p
          role="alert"
          id="error-kronologi-tanggal"
          className="text-sm text-destructive"
        >
          Tanggal kunjungan saat ini tidak boleh lebih awal dari tanggal
          kunjungan pertama. Harap koreksi tanggal kunjungan pertama atau usia
          kehamilan awal.
        </p>
      ) : null}
    </div>
  );
}
