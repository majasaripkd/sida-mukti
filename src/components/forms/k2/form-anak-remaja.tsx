"use client";

import { useEffect, useMemo, useState } from "react";
import { Lock } from "lucide-react";

import { AutoFillField } from "@/components/ui/auto-fill-field";
import { Badge } from "@/components/ui/badge";
import { ChoiceChip, ChoiceChipGroup } from "@/components/ui/choice-chip";
import { FormField, FormSection } from "@/components/ui/form-section";
import { HelperText } from "@/components/ui/helper-text";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import {
  evaluasiKesimpulanRujukanAnakRemaja,
  klasifikasiTekananDarahK2,
  type TekananDarahOption,
  TEKANAN_DARAH_OPTIONS,
} from "@/lib/validations/k2-anak-remaja";
import { cn, formatJenisKelamin, getTodayJakartaDateString } from "@/lib/utils";
import {
  RiwayatDataAwalControls,
  saveRiwayatDataAwalClient,
  type RiwayatDataAwalFeedback,
} from "@/components/forms/shared/riwayat-data-awal-controls";
import type {
  RiwayatDataAwalBlok,
  RiwayatDataAwalSavedPayload,
} from "@/lib/validations/riwayat-data-awal";
import type { QueueCategory } from "@/types/queue";

// ─── Data 1x Manual — Riwayat Keluarga (Penyakit) & Perilaku Berisiko ────────
//
// Berdasarkan K2_AnakRemaja.md §Identitas › Aturan Pengisian Data Satu Kali:
//
// - Kunjungan pertama (riwayatKeluargaPenyakit === null &&
//   perilakuBerisikoDiriSendiri === null):
//     Kedua field ditampilkan sebagai input aktif (Choice Chips).
//     Kader mengisi secara manual.
//     Nilai disimpan di dalam payload_jawaban (JSONB) pada tabel hasil_skrining.
//
// - Kunjungan ke-2 dan seterusnya (salah satu atau keduanya non-null):
//     Seluruh pilihan chips tetap ditampilkan namun dalam kondisi nonaktif (disabled/terkunci).
//     Nilai berasal dari riwayat hasil_skrining kunjungan pertama.
//     Dilengkapi icon gembok (Lock) dan hover tooltip: "Diisi pada kunjungan pertama. Tidak dapat diubah."
//     Tidak dapat diubah oleh kader.
//
// - Data tetap disimpan secara permanen sebagai arsip riwayat medis.
// - Data tidak boleh dihapus oleh sistem.

const RIWAYAT_KELUARGA_PENYAKIT_OPTIONS = [
  "Hipertensi",
  "DM (Diabetes Melitus)",
  "Stroke",
  "Jantung",
  "Asma",
  "Kanker",
  "Kolesterol Tinggi",
] as const;

const PERILAKU_BERISIKO_OPTIONS = [
  "Merokok",
  "Mengonsumsi alkohol",
  "Penyalahgunaan obat-obatan/narkoba",
  "Perilaku berkendara tidak aman (misal tidak menggunakan helm/balapan liar)",
  "Kurangnya aktivitas fisik (sedentary lifestyle) atau perilaku makan yang menyimpang",
] as const;

type RiwayatKeluargaPenyakitOption =
  (typeof RIWAYAT_KELUARGA_PENYAKIT_OPTIONS)[number];
type PerilakuBerisikoOption = (typeof PERILAKU_BERISIKO_OPTIONS)[number];

// ─── Klasifikasi IMT ─────────────────────────────────────────────────────────
//
// Rentang nilai IMT yang digunakan untuk menentukan klasifikasi secara otomatis.
// Sumber rentang: standar IMT yang berlaku (external dependency).
// Jika belum ditetapkan secara eksplisit oleh sistem, gunakan referensi umum:
//   SK (Sangat Kurus) : IMT < 17.0
//   K  (Kurus)        : 17.0 ≤ IMT < 18.5
//   N  (Normal)       : 18.5 ≤ IMT < 25.0
//   G  (Gemuk)        : 25.0 ≤ IMT < 27.0
//   O  (Obesitas)     : IMT ≥ 27.0
//
// Catatan: Rentang di atas merupakan external dependency.
// Perbarui konstanta berikut sesuai spesifikasi resmi yang ditetapkan.

const IMT_CHIPS = [
  "Sangat Kurus (SK)",
  "Kurus (K)",
  "Normal (N)",
  "Gemuk (G)",
  "Obesitas (O)",
] as const;

type ImtKlasifikasi = (typeof IMT_CHIPS)[number];

/**
 * Mengklasifikasikan nilai IMT menjadi salah satu dari 5 kategori.
 * Rentang nilai adalah external dependency; nilai berikut adalah referensi umum.
 * (K2_AnakRemaja.md §Section 2 – IMT)
 */
function klasifikasiImt(imt: number): ImtKlasifikasi {
  if (imt < 17.0) return "Sangat Kurus (SK)";
  if (imt < 18.5) return "Kurus (K)";
  if (imt < 25.0) return "Normal (N)";
  if (imt < 27.0) return "Gemuk (G)";
  return "Obesitas (O)";
}

/**
 * Menghitung IMT dari Berat Badan (kg) dan Tinggi Badan (cm).
 * Rumus: BB / (TB/100)^2
 * Mengembalikan null jika input tidak valid atau tidak memenuhi batas minimum.
 * (K2_AnakRemaja.md §Section 2 – IMT)
 */
function hitungImt(bbStr: string, tbStr: string): number | null {
  // Sanitasi input: parse string ke number, tangani koma desimal
  const bb = parseFloat(bbStr.replace(",", "."));
  const tb = parseFloat(tbStr.replace(",", "."));

  // Validasi: keduanya harus angka valid > 0
  if (isNaN(bb) || isNaN(tb) || bb <= 0 || tb <= 0) return null;

  // Batas minimum rasionalitas anatomis (K2_AnakRemaja.md §Section 2)
  if (bb <= 1) return null; // BB > 1 kg
  if (tb <= 20) return null; // TB > 20 cm

  // Kalkulasi IMT: BB / (TB/100)^2
  const tbMeter = tb / 100;
  const imt = bb / (tbMeter * tbMeter);

  // Pembulatan 1-2 angka di belakang koma
  return Math.round(imt * 100) / 100;
}

/**
 * Visual outline icon gembok untuk field yang terkunci oleh sistem.
 */
function LockIcon() {
  return (
    <Lock
      aria-hidden="true"
      className="size-4 shrink-0 text-muted-foreground"
    />
  );
}

// ─── Tooltip Pembungkus untuk Opsi Terkunci (Read-Only) ──────────────────────
function LockedChoiceTooltip({
  isLocked,
  children,
  message = "Diisi pada kunjungan pertama. Klik Edit Riwayat untuk mengubah.",
}: Readonly<{
  isLocked: boolean;
  children: React.ReactNode;
  message?: string;
}>) {
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div
      className={cn(
        "relative w-full h-full flex flex-col",
        isLocked && "group/locked-choice cursor-not-allowed",
      )}
      onMouseEnter={() => {
        if (isLocked) setShowTooltip(true);
      }}
      onMouseLeave={() => {
        if (isLocked) setShowTooltip(false);
      }}
      onFocus={() => {
        if (isLocked) setShowTooltip(true);
      }}
      onBlur={() => {
        if (isLocked) setShowTooltip(false);
      }}
      onTouchStart={() => {
        if (isLocked) setShowTooltip((prev) => !prev);
      }}
    >
      {children}
      {isLocked && showTooltip && (
        <div
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 z-50 mb-1.5 w-max max-w-[calc(100vw-2rem)] sm:max-w-none whitespace-normal sm:whitespace-nowrap rounded-md bg-gray-800 px-2.5 py-1 text-center text-xs font-medium text-white shadow-lg animate-in fade-in zoom-in-95 duration-150 select-none"
        >
          {message}
          <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-800" />
        </div>
      )}
    </div>
  );
}

/**
 * Format string tanggal ISO (YYYY-MM-DD) ke format display Indonesia (DD/MM/YYYY).
 */
function formatTanggalDisplay(isoDate?: string): string {
  if (!isoDate) return "-";
  const dateOnly = isoDate.slice(0, 10);
  const [year, month, day] = dateOnly.split("-");
  return year && month && day ? `${day}/${month}/${year}` : isoDate;
}

/**
 * Field tampilan terkunci (read-only) untuk data yang ditarik otomatis dari master warga.
 */
function AutoFillLockedField({
  label,
  value,
  id,
}: Readonly<{
  label: string;
  value: string;
  id?: string;
}>) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-foreground">
      {label}
      <Input
        id={id}
        value={value}
        readOnly
        aria-readonly="true"
        className="h-8 text-xs bg-muted text-muted-foreground cursor-not-allowed"
      />
    </label>
  );
}

/**
 * Form K2 Anak/Remaja.
 *
 * Menampilkan section Identitas – Aturan Pengisian Data Satu Kali:
 * field Riwayat Keluarga (Penyakit) dan Perilaku Berisiko Diri Sendiri
 * sebagai bagian pertama dari form ini (Identitas).
 *
 * - Jika riwayatKeluargaPenyakit dan perilakuBerisikoDiriSendiri null
 *   (kunjungan pertama): editable (Choice Chips aktif).
 * - Jika salah satu atau keduanya non-null (kunjungan ke-2+): read-only (terkunci).
 */
export function FormAnakRemaja({
  queueId,
  category,
  nama = "",
  nik = "",
  tanggalLahir = "",
  rtRw = "",
  noHp: initialNoHp = null,
  namaIbu: initialNamaIbu = null,
  namaAyah: initialNamaAyah = null,
  usia,
  jenisKelamin,
  riwayatKeluargaPenyakit: initialRiwayatKeluargaPenyakit,
  perilakuBerisikoDiriSendiri: initialPerilakuBerisikoDiriSendiri,
  riwayatEvaluasiTahunan: _riwayatEvaluasiTahunan,
  catatanEvaluasiSebelumnya,
  draftAnswers,
  onPayloadChange,
  onEditStateChange,
  onRiwayatDataAwalSaved,
  onRequirePetugas,
}: Readonly<{
  queueId?: string;
  category?: QueueCategory;
  nama?: string;
  nik?: string;
  tanggalLahir?: string;
  rtRw?: string;
  noHp?: string | null;
  /** Nama Ibu dari master_warga. */
  namaIbu?: string | null;
  /** Nama Ayah dari master_warga. */
  namaAyah?: string | null;
  usia: number;
  jenisKelamin: string;
  /**
   * Data Riwayat Keluarga (Penyakit) dari kunjungan pertama.
   * null  = belum pernah diisi; kader dapat mengisi pada kunjungan ini.
   * non-null = sudah diisi; field terkunci (read-only).
   */
  riwayatKeluargaPenyakit: string[] | null;
  /**
   * Data Perilaku Berisiko Diri Sendiri dari kunjungan pertama.
   * null  = belum pernah diisi; kader dapat mengisi pada kunjungan ini.
   * non-null = sudah diisi; field terkunci (read-only).
   */
  perilakuBerisikoDiriSendiri: string[] | null;
  /**
   * Catatan evaluasi Section 4 sebelumnya (hanya sebagai referensi, tidak membatasi pengisian baru).
   */
  riwayatEvaluasiTahunan?: boolean;
  /**
   * Teks Referensi Mini dari kunjungan evaluasi terakhir.
   */
  catatanEvaluasiSebelumnya?: string | null;
  /** Draf jawaban tersimpan dari Local Storage (jika ada). */
  draftAnswers?: Record<string, unknown> | null;
  /**
   * Callback untuk sinkronisasi payload jawaban ke parent screening gate.
   */
  onPayloadChange?: (payload: {
    answers: Record<string, unknown>;
    kesimpulanRujukan: boolean;
    indikatorTbcPositif: boolean;
    isValid: boolean;
    errors?: string[];
  }) => void;
  onEditStateChange?: (blok: RiwayatDataAwalBlok, isEditing: boolean) => void;
  onRiwayatDataAwalSaved?: (saved: RiwayatDataAwalSavedPayload) => void;
  onRequirePetugas?: () => void;
}>) {
  // Field data pelengkap yang dapat diisi jika belum ada di master_warga
  const isNamaIbuEditable = !initialNamaIbu;
  const [namaIbuDraft, setNamaIbuDraft] = useState<string>(
    () => (typeof draftAnswers?.nama_ibu === "string" ? draftAnswers.nama_ibu : initialNamaIbu ?? "")
  );

  const isNamaAyahEditable = !initialNamaAyah;
  const [namaAyahDraft, setNamaAyahDraft] = useState<string>(
    () => (typeof draftAnswers?.nama_ayah === "string" ? draftAnswers.nama_ayah : initialNamaAyah ?? "")
  );

  // Field No. HP dapat diedit jika null/kosong di master_warga
  const isNoHpEditable = !initialNoHp;
  const [noHpDraft, setNoHpDraft] = useState<string>(
    () => (typeof draftAnswers?.no_hp === "string" ? draftAnswers.no_hp : initialNoHp ?? "")
  );
  const [noHpError, setNoHpError] = useState<string>("");

  function handleNoHpChange(val: string) {
    setNoHpDraft(val);
    if (val === "") {
      setNoHpError("");
    } else if (!/^[0-9]+$/.test(val)) {
      setNoHpError("No. HP hanya boleh berisi angka (0-9).");
    } else if (val.length > 15) {
      setNoHpError("Panjang No. HP maksimal 15 digit.");
    } else {
      setNoHpError("");
    }
  }

  const [savedRiwayatKeluarga, setSavedRiwayatKeluarga] = useState<string[] | null>(
    initialRiwayatKeluargaPenyakit,
  );
  const [savedPerilakuBerisiko, setSavedPerilakuBerisiko] = useState<string[] | null>(
    initialPerilakuBerisikoDiriSendiri,
  );
  const [isEditingRiwayat, setIsEditingRiwayat] = useState(false);
  const [isSavingRiwayat, setIsSavingRiwayat] = useState(false);
  const [riwayatFeedback, setRiwayatFeedback] = useState<RiwayatDataAwalFeedback | null>(null);

  useEffect(() => {
    if (!isEditingRiwayat) {
      setSavedRiwayatKeluarga(initialRiwayatKeluargaPenyakit);
      setSavedPerilakuBerisiko(initialPerilakuBerisikoDiriSendiri);
    }
  }, [
    isEditingRiwayat,
    initialRiwayatKeluargaPenyakit,
    initialPerilakuBerisikoDiriSendiri,
  ]);

  useEffect(() => {
    return () => {
      onEditStateChange?.("K2_ANAK_REMAJA_RIWAYAT_PERILAKU", false);
    };
  }, [onEditStateChange]);

  const isPersistedRiwayat =
    savedRiwayatKeluarga !== null ||
    savedPerilakuBerisiko !== null;

  /**
   * Default terkunci pada kunjungan ke-2+; terbuka pada kunjungan ke-1 atau saat mode Edit aktif.
   */
  const isLocked = isPersistedRiwayat && !isEditingRiwayat;

  // State input untuk kunjungan pertama atau saat mode Edit aktif.
  const [riwayatKeluarga, setRiwayatKeluarga] = useState<
    RiwayatKeluargaPenyakitOption[]
  >(() =>
    isPersistedRiwayat
      ? ((initialRiwayatKeluargaPenyakit ?? []) as RiwayatKeluargaPenyakitOption[])
      : ((draftAnswers?.riwayat_keluarga_penyakit as RiwayatKeluargaPenyakitOption[]) ?? []),
  );
  const [perilakuBerisiko, setPerilakuBerisiko] = useState<
    PerilakuBerisikoOption[]
  >(() =>
    isPersistedRiwayat
      ? ((initialPerilakuBerisikoDiriSendiri ?? []) as PerilakuBerisikoOption[])
      : ((draftAnswers?.perilaku_berisiko_diri_sendiri as PerilakuBerisikoOption[]) ?? []),
  );

  function handleStartEditRiwayat() {
    setRiwayatKeluarga(
      ((savedRiwayatKeluarga ?? []) as RiwayatKeluargaPenyakitOption[]).slice(),
    );
    setPerilakuBerisiko(
      ((savedPerilakuBerisiko ?? []) as PerilakuBerisikoOption[]).slice(),
    );
    setRiwayatFeedback(null);
    setIsEditingRiwayat(true);
    onEditStateChange?.("K2_ANAK_REMAJA_RIWAYAT_PERILAKU", true);
  }

  function handleCancelEditRiwayat() {
    setRiwayatKeluarga(
      ((savedRiwayatKeluarga ?? []) as RiwayatKeluargaPenyakitOption[]).slice(),
    );
    setPerilakuBerisiko(
      ((savedPerilakuBerisiko ?? []) as PerilakuBerisikoOption[]).slice(),
    );
    setRiwayatFeedback(null);
    setIsEditingRiwayat(false);
    onEditStateChange?.("K2_ANAK_REMAJA_RIWAYAT_PERILAKU", false);
  }

  async function handleSaveRiwayat() {
    if (!queueId || !category || isSavingRiwayat) return;
    setIsSavingRiwayat(true);
    setRiwayatFeedback(null);

    const result = await saveRiwayatDataAwalClient(queueId, {
      category: "KLUSTER_2",
      blok: "K2_ANAK_REMAJA_RIWAYAT_PERILAKU",
      data: {
        riwayat_keluarga_penyakit: riwayatKeluarga,
        perilaku_berisiko_diri_sendiri: perilakuBerisiko,
      },
    });

    setIsSavingRiwayat(false);
    if (!result.ok) {
      if (result.requiresPetugas) {
        onRequirePetugas?.();
      }
      setRiwayatFeedback({ type: "error", message: result.message });
      return;
    }

    if (result.payload.blok === "K2_ANAK_REMAJA_RIWAYAT_PERILAKU") {
      setSavedRiwayatKeluarga(result.payload.data.riwayat_keluarga_penyakit);
      setSavedPerilakuBerisiko(result.payload.data.perilaku_berisiko_diri_sendiri);
      onRiwayatDataAwalSaved?.(result.payload);
    }

    setIsEditingRiwayat(false);
    onEditStateChange?.("K2_ANAK_REMAJA_RIWAYAT_PERILAKU", false);
    setRiwayatFeedback({
      type: "success",
      message: "Riwayat penyakit dan perilaku berisiko berhasil disimpan.",
    });
  }

  // ─── State Section 1 ───────────────────────────────────────────────────────
  // Waktu ke Posyandu: representasi UI dari riwayat_pendaftaran.waktu_daftar.
  // Default: hari ini; nilai maksimum yang diperbolehkan: hari ini.
  // (K2_AnakRemaja.md §Section 1)
  const todayIso = getTodayJakartaDateString();
  const [waktuKePosyandu, setWaktuKePosyandu] = useState<string>(
    () => (typeof draftAnswers?.waktu_ke_posyandu === "string" ? draftAnswers.waktu_ke_posyandu : todayIso)
  );

  // ─── State Section 2 ───────────────────────────────────────────────────────
  // Berat Badan dan Tinggi Badan sebagai string agar angka 0 depan tidak hilang
  // dan agar input kosong (backspace) dapat terdeteksi secara akurat.
  // (K2_AnakRemaja.md §Section 2)
  const [beratBadan, setBeratBadan] = useState<string>(
    () => (draftAnswers?.berat_badan != null ? String(draftAnswers.berat_badan) : "")
  );
  const [tinggiBadan, setTinggiBadan] = useState<string>(
    () => (draftAnswers?.tinggi_badan != null ? String(draftAnswers.tinggi_badan) : "")
  );

  // Nilai IMT yang dihitung otomatis; null = belum terhitung / input kosong.
  const [imtOtomatis, setImtOtomatis] = useState<number | null>(
    () => (typeof draftAnswers?.imt === "number" ? draftAnswers.imt : null)
  );

  // Pilihan IMT saat ini: bisa dari kalkulasi otomatis atau override manual.
  const [imtKlasifikasi, setImtKlasifikasi] = useState<ImtKlasifikasi | null>(
    () => (draftAnswers?.imt_klasifikasi as ImtKlasifikasi) ?? null
  );

  // Apakah kader sudah melakukan manual override pada pilihan IMT.
  const [imtIsOverridden, setImtIsOverridden] = useState<boolean>(
    () => Boolean(draftAnswers?.imt_is_overridden)
  );

  // ─── State Section 3 ───────────────────────────────────────────────────────
  // (K2_AnakRemaja.md §Section 3)
  // Section 3 selalu aktif untuk usia 6–17 tahun (batasan usia dihapus).

  const [lingkarPerut, setLingkarPerut] = useState<string>(
    () => (draftAnswers?.lingkar_perut != null ? String(draftAnswers.lingkar_perut) : "")
  );
  const [sistole, setSistole] = useState<string>(
    () => (draftAnswers?.sistole != null ? String(draftAnswers.sistole) : "")
  );
  const [diastole, setDiastole] = useState<string>(
    () => (draftAnswers?.diastole != null ? String(draftAnswers.diastole) : "")
  );

  type TekananDarahKlasifikasi = TekananDarahOption;
  const [tekananDarah, setTekananDarah] = useState<TekananDarahKlasifikasi | null>(
    () => {
      if (draftAnswers?.tekanan_darah) {
        return draftAnswers.tekanan_darah as TekananDarahKlasifikasi;
      }
      if (draftAnswers?.sistole != null && draftAnswers?.diastole != null) {
        return klasifikasiTekananDarahK2(draftAnswers.sistole as number, draftAnswers.diastole as number);
      }
      return null;
    }
  );
  const [kadarGulaDarah, setKadarGulaDarah] = useState<string>(
    () => (draftAnswers?.kadar_gula_darah != null ? String(draftAnswers.kadar_gula_darah) : "")
  );
  const [gulaDarah, setGulaDarah] = useState<TekananDarahKlasifikasi | null>(
    () => (draftAnswers?.gula_darah as TekananDarahKlasifikasi) ?? null
  );

  // ─── State Section 4 ───────────────────────────────────────────────────────
  // (K2_AnakRemaja.md §Section 4)
  // Section 4 selalu aktif untuk seluruh usia 6–17 tahun, semua jenis kelamin,
  // tanpa batasan frekuensi tahunan (batasan dihapus sesuai kebijakan baru).

  // Field input
  const [kadarHb, setKadarHb] = useState<string>(
    () => (draftAnswers?.kadar_hb != null ? String(draftAnswers.kadar_hb) : "")
  );
  type AnemiaKlasifikasi = "Ya" | "Tidak";
  const [anemia, setAnemia] = useState<AnemiaKlasifikasi | null>(
    () => (draftAnswers?.anemia as AnemiaKlasifikasi) ?? null
  );

  /**
   * Handler perubahan Sistole.
   * - Mengotomatiskan klasifikasi Tekanan Darah saat Sistole & Diastole valid.
   * - Mengosongkan klasifikasi (auto-clear) jika salah satu field kosong.
   */
  function handleSistoleChange(val: string) {
    setSistole(val);
    if (!val.trim() || !diastole.trim()) {
      setTekananDarah(null);
    } else {
      setTekananDarah(klasifikasiTekananDarahK2(val, diastole));
    }
  }

  /**
   * Handler perubahan Diastole.
   * - Mengotomatiskan klasifikasi Tekanan Darah saat Sistole & Diastole valid.
   * - Mengosongkan klasifikasi (auto-clear) jika salah satu field kosong.
   */
  function handleDiastoleChange(val: string) {
    setDiastole(val);
    if (!sistole.trim() || !val.trim()) {
      setTekananDarah(null);
    } else {
      setTekananDarah(klasifikasiTekananDarahK2(sistole, val));
    }
  }

  /**
   * Handler perubahan Kadar Hb.
   */
  function handleKadarHbChange(val: string) {
    setKadarHb(val);
  }



  // Indikator Rujukan Section 4
  const isSection4WajibRujuk = anemia === "Ya";

  // ─── State Section 5 ───────────────────────────────────────────────────────
  // (K2_AnakRemaja.md §Section 5)
  type YaTidak = "Ya" | "Tidak";
  const [batukTerusMenerus, setBatukTerusMenerus] = useState<YaTidak | null>(
    () => (draftAnswers?.batuk_terus_menerus as YaTidak) ?? null
  );
  const [demamLebihDari2Minggu, setDemamLebihDari2Minggu] = useState<YaTidak | null>(
    () => (draftAnswers?.demam_lebih_2_minggu as YaTidak) ?? null
  );
  const [beratBadanTidakNaikTurun, setBeratBadanTidakNaikTurun] = useState<YaTidak | null>(
    () => (draftAnswers?.bb_tidak_naik_turun_2_bulan as YaTidak) ?? null
  );
  const [kontakEratTbc, setKontakEratTbc] = useState<YaTidak | null>(
    () => (draftAnswers?.kontak_erat_pasien_tbc as YaTidak) ?? null
  );

  // Indikator Rujukan Section 5
  // "Jika 2 gejala terpenuhi, maka sasaran wajib rujuk".
  const gejalaTerpenuhiCount = [
    batukTerusMenerus,
    demamLebihDari2Minggu,
    beratBadanTidakNaikTurun,
    kontakEratTbc
  ].filter(val => val === "Ya").length;
  const isSection5WajibRujuk = gejalaTerpenuhiCount >= 2;

  // ─── State Section 6 ───────────────────────────────────────────────────────
  // (K2_AnakRemaja.md §Section 6)
  const [home, setHome] = useState<YaTidak | null>(
    () => (draftAnswers?.headsss_home as YaTidak) ?? null
  );
  const [education, setEducation] = useState<YaTidak | null>(
    () => (draftAnswers?.headsss_education as YaTidak) ?? null
  );
  const [eating, setEating] = useState<YaTidak | null>(
    () => (draftAnswers?.headsss_eating as YaTidak) ?? null
  );
  const [activity, setActivity] = useState<YaTidak | null>(
    () => (draftAnswers?.headsss_activity as YaTidak) ?? null
  );
  const [drugs, setDrugs] = useState<YaTidak | null>(
    () => (draftAnswers?.headsss_drugs as YaTidak) ?? null
  );
  const [sexuality, setSexuality] = useState<YaTidak | null>(
    () => (draftAnswers?.headsss_sexuality as YaTidak) ?? null
  );
  const [selfImage, setSelfImage] = useState<YaTidak | null>(
    () => (draftAnswers?.headsss_self_image as YaTidak) ?? null
  );
  const [safety, setSafety] = useState<YaTidak | null>(
    () => (draftAnswers?.headsss_safety as YaTidak) ?? null
  );

  // Section 6 selalu aktif untuk usia 6–17 tahun (batasan usia dihapus).

  const isSection6WajibRujuk =
    home === "Tidak" ||
    activity === "Tidak" ||
    education === "Ya" ||
    eating === "Ya" ||
    drugs === "Ya" ||
    sexuality === "Ya" ||
    selfImage === "Ya" ||
    safety === "Ya";

  // ─── State Section 7 ───────────────────────────────────────────────────────
  // (K2_AnakRemaja.md §Section 7)
  const [edukasi, setEdukasi] = useState<YaTidak | null>(
    () => (draftAnswers?.edukasi as YaTidak) ?? null
  );
  const [keteranganEdukasi, setKeteranganEdukasi] = useState<string>(
    () => (typeof draftAnswers?.keterangan_edukasi === "string" ? draftAnswers.keterangan_edukasi : "")
  );

  const [rujuk, setRujuk] = useState<YaTidak | null>(
    () => (draftAnswers?.rujuk as YaTidak) ?? null
  );
  const [keteranganRujuk, setKeteranganRujuk] = useState<string>(
    () => (typeof draftAnswers?.keterangan_rujuk === "string" ? draftAnswers.keterangan_rujuk : "")
  );

  /**
   * Handler perubahan Berat Badan.
   * Menghitung ulang IMT dan memilih klasifikasi otomatis.
   * Jika BB dikosongkan (backspace), clear IMT dan deselect chips.
   * Override manual direset jika source field berubah ke nilai valid baru.
   * (K2_AnakRemaja.md §Section 2 – IMT)
   */
  function handleBeratBadanChange(val: string) {
    setBeratBadan(val);
    const imt = hitungImt(val, tinggiBadan);
    setImtOtomatis(imt);
    if (imt !== null) {
      // Hitung ulang klasifikasi otomatis; reset override karena source berubah.
      setImtKlasifikasi(klasifikasiImt(imt));
      setImtIsOverridden(false);
    } else {
      // BB kosong / tidak valid → clear IMT dan deselect chips.
      setImtKlasifikasi(null);
      setImtIsOverridden(false);
    }
  }

  /**
   * Handler perubahan Tinggi Badan.
   * Menghitung ulang IMT dan memilih klasifikasi otomatis.
   * Jika TB dikosongkan (backspace), clear IMT dan deselect chips.
   * Override manual direset jika source field berubah ke nilai valid baru.
   * (K2_AnakRemaja.md §Section 2 – IMT)
   */
  function handleTinggiBadanChange(val: string) {
    setTinggiBadan(val);
    const imt = hitungImt(beratBadan, val);
    setImtOtomatis(imt);
    if (imt !== null) {
      // Hitung ulang klasifikasi otomatis; reset override karena source berubah.
      setImtKlasifikasi(klasifikasiImt(imt));
      setImtIsOverridden(false);
    } else {
      // TB kosong / tidak valid → clear IMT dan deselect chips.
      setImtKlasifikasi(null);
      setImtIsOverridden(false);
    }
  }

  function toggleRiwayatKeluarga(option: RiwayatKeluargaPenyakitOption) {
    if (isLocked) return;
    setRiwayatKeluarga((current) =>
      current.includes(option)
        ? current.filter((v) => v !== option)
        : [...current, option],
    );
  }

  function togglePerilakuBerisiko(option: PerilakuBerisikoOption) {
    if (isLocked) return;
    setPerilakuBerisiko((current) =>
      current.includes(option)
        ? current.filter((v) => v !== option)
        : [...current, option],
    );
  }

  // Nilai yang ditampilkan dalam mode locked berasal dari data tersimpan terkini.
  const displayedRiwayatKeluarga: string[] = useMemo(
    () => (isLocked ? (savedRiwayatKeluarga ?? []) : riwayatKeluarga),
    [isLocked, savedRiwayatKeluarga, riwayatKeluarga],
  );
  const displayedPerilakuBerisiko: string[] = useMemo(
    () => (isLocked ? (savedPerilakuBerisiko ?? []) : perilakuBerisiko),
    [isLocked, savedPerilakuBerisiko, perilakuBerisiko],
  );

  useEffect(() => {
    const answers: Record<string, unknown> = {
      // Identitas
      nama_ibu: namaIbuDraft || null,
      nama_ayah: namaAyahDraft || null,
      no_hp: noHpDraft || null,
      riwayat_keluarga_penyakit: displayedRiwayatKeluarga,
      perilaku_berisiko_diri_sendiri: displayedPerilakuBerisiko,
      usia,
      waktu_ke_posyandu: waktuKePosyandu,
      berat_badan: beratBadan ? parseFloat(beratBadan.replace(",", ".")) : null,
      tinggi_badan: tinggiBadan ? parseFloat(tinggiBadan.replace(",", ".")) : null,
      imt: imtOtomatis,
      klasifikasi_imt: imtKlasifikasi,
      lingkar_perut: lingkarPerut ? parseFloat(lingkarPerut.replace(",", ".")) : null,
      sistole: sistole ? parseInt(sistole, 10) : null,
      diastole: diastole ? parseInt(diastole, 10) : null,
      tekanan_darah: tekananDarah,
      kadar_gula_darah: kadarGulaDarah ? parseFloat(kadarGulaDarah.replace(",", ".")) : null,
      gula_darah: gulaDarah,
      kadar_hb: kadarHb ? parseFloat(kadarHb.replace(",", ".")) : null,
      anemia: anemia,
      batuk_terus_menerus: batukTerusMenerus,
      demam_lebih_2_minggu: demamLebihDari2Minggu,
      bb_tidak_naik_turun_2_bulan: beratBadanTidakNaikTurun,
      kontak_erat_tbc: kontakEratTbc,
      home: home,
      education: education,
      eating: eating,
      activity: activity,
      drugs: drugs,
      sexuality: sexuality,
      self_image: selfImage,
      safety: safety,
      edukasi: edukasi,
      keterangan_edukasi: keteranganEdukasi,
      rujuk: rujuk,
      keterangan_rujuk: keteranganRujuk,
    };

    const errors: string[] = [];
    const hasSistoleOrDiastole = sistole.trim() !== "" || diastole.trim() !== "";
    if (hasSistoleOrDiastole && !tekananDarah) {
      errors.push("Klasifikasi Tekanan Darah wajib dipilih jika Sistole/Diastole diisi.");
    }
    if (noHpError) errors.push(noHpError);
    if (!waktuKePosyandu) errors.push("Waktu ke Posyandu wajib diisi.");
    if (!beratBadan || isNaN(parseFloat(beratBadan.replace(",", ".")))) {
      errors.push("Berat badan wajib diisi.");
    }
    if (!tinggiBadan || isNaN(parseFloat(tinggiBadan.replace(",", ".")))) {
      errors.push("Tinggi badan wajib diisi.");
    }
    if (!imtKlasifikasi) {
      errors.push("Klasifikasi IMT belum ditentukan.");
    }

    if (!batukTerusMenerus || !demamLebihDari2Minggu || !beratBadanTidakNaikTurun || !kontakEratTbc) {
      errors.push("Seluruh pertanyaan skrining TBC pada Section 5 wajib dijawab.");
    }

    if (!home || !education || !eating || !activity || !drugs || !sexuality || !selfImage || !safety) {
      errors.push("Seluruh kuesioner HEADSSS pada Section 6 wajib dijawab.");
    }

    if (!edukasi) {
      errors.push("Pilihan edukasi pada Section 7 wajib dipilih.");
    } else if (!keteranganEdukasi?.trim()) {
      errors.push("Keterangan edukasi pada Section 7 wajib diisi.");
    }

    if (!rujuk) {
      errors.push("Pilihan rujuk pada Section 7 wajib dipilih.");
    } else if (rujuk === "Ya" && !keteranganRujuk?.trim()) {
      errors.push("Keterangan rujukan pada Section 7 wajib diisi jika memilih Ya.");
    }

    const { kesimpulanRujukan, indikatorTbcPositif } = evaluasiKesimpulanRujukanAnakRemaja(answers);

    onPayloadChange?.({
      answers,
      kesimpulanRujukan,
      indikatorTbcPositif,
      isValid: errors.length === 0,
      errors,
    });
  }, [
    displayedRiwayatKeluarga, displayedPerilakuBerisiko,
    namaIbuDraft, namaAyahDraft,
    noHpDraft, noHpError,
    usia, waktuKePosyandu,
    beratBadan, tinggiBadan, imtOtomatis, imtKlasifikasi,
    lingkarPerut, sistole, diastole, tekananDarah, kadarGulaDarah, gulaDarah,
    kadarHb, anemia,
    batukTerusMenerus, demamLebihDari2Minggu, beratBadanTidakNaikTurun, kontakEratTbc,
    home, education, eating, activity, drugs, sexuality, selfImage, safety,
    edukasi, keteranganEdukasi, rujuk, keteranganRujuk,
    onPayloadChange,
  ]);

  return (
    <div className="space-y-8">
      <FormSection title="Identitas">
        <FormField>
          <div className="grid gap-3 md:grid-cols-2">
            <AutoFillLockedField
              id="identitas-ar-nama"
              label="Nama"
              value={nama || "-"}
            />
            <AutoFillLockedField
              id="identitas-ar-jenis-kelamin"
              label="Jenis Kelamin"
              value={formatJenisKelamin(jenisKelamin)}
            />
            <AutoFillLockedField
              id="identitas-ar-nik"
              label="NIK"
              value={nik || "-"}
            />
            <AutoFillLockedField
              id="identitas-ar-tanggal-lahir"
              label="Tanggal Lahir"
              value={formatTanggalDisplay(tanggalLahir)}
            />
            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
              No. HP
              <Input
                id="identitas-ar-no-hp"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={noHpDraft}
                readOnly={!isNoHpEditable}
                aria-readonly={!isNoHpEditable}
                maxLength={15}
                onChange={(event) => handleNoHpChange(event.target.value)}
                className={cn(
                  "h-8 text-xs",
                  !isNoHpEditable &&
                  "bg-muted text-muted-foreground cursor-not-allowed",
                )}
                placeholder={
                  isNoHpEditable ? "Opsional" : undefined
                }
              />
              {noHpError ? (
                <p role="alert" className="text-xs text-destructive">
                  {noHpError}
                </p>
              ) : null}
            </label>
            <AutoFillLockedField
              id="identitas-ar-rt-rw"
              label="RT/RW"
              value={rtRw || "-"}
            />

            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
              Nama Ibu
              <Input
                id="identitas-ar-nama-ibu"
                type="text"
                value={namaIbuDraft}
                readOnly={!isNamaIbuEditable}
                aria-readonly={!isNamaIbuEditable}
                maxLength={100}
                onChange={(event) => setNamaIbuDraft(event.target.value)}
                className={cn(
                  "h-8 text-xs",
                  !isNamaIbuEditable &&
                  "bg-muted text-muted-foreground cursor-not-allowed",
                )}
                placeholder={
                  isNamaIbuEditable ? "Opsional" : undefined
                }
              />
            </label>

            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
              Nama Ayah
              <Input
                id="identitas-ar-nama-ayah"
                type="text"
                value={namaAyahDraft}
                readOnly={!isNamaAyahEditable}
                aria-readonly={!isNamaAyahEditable}
                maxLength={100}
                onChange={(event) => setNamaAyahDraft(event.target.value)}
                className={cn(
                  "h-8 text-xs",
                  !isNamaAyahEditable &&
                  "bg-muted text-muted-foreground cursor-not-allowed",
                )}
                placeholder={
                  isNamaAyahEditable ? "Opsional" : undefined
                }
              />
            </label>
          </div>
        </FormField>

        {/*
         * Riwayat Keluarga (Penyakit) & Perilaku Berisiko Diri Sendiri — Data 1x Manual
         * (K2_AnakRemaja.md §Identitas › Aturan Pengisian Data Satu Kali)
         *
         * Pada kunjungan pertama field dapat diisi; kunjungan ke-2+
         * field terkunci (read-only) karena data berasal dari riwayat skrining.
         */}
        <FormField>
          <div className="grid gap-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium text-foreground">
                Riwayat Keluarga (Penyakit)
              </span>
              {isLocked && <LockIcon />}
            </div>
            {!isLocked && (
              <p className="text-[10px] text-muted-foreground">Pilih jika ada:</p>
            )}
            <ChoiceChipGroup label="Riwayat Keluarga (Penyakit)">
              {RIWAYAT_KELUARGA_PENYAKIT_OPTIONS.map((option) => (
                <LockedChoiceTooltip key={option} isLocked={isLocked}>
                  <ChoiceChip
                    selected={displayedRiwayatKeluarga.includes(option)}
                    disabled={isLocked}
                    onToggle={() => toggleRiwayatKeluarga(option)}
                  >
                    {option}
                  </ChoiceChip>
                </LockedChoiceTooltip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium text-foreground">
                Perilaku Berisiko Diri Sendiri
              </span>
              {isLocked && <LockIcon />}
            </div>
            {!isLocked && (
              <p className="text-[10px] text-muted-foreground">Pilih jika ada:</p>
            )}
            <ChoiceChipGroup
              label="Perilaku Berisiko Diri Sendiri"
              className="flex-col items-start"
            >
              {PERILAKU_BERISIKO_OPTIONS.map((option) => (
                <LockedChoiceTooltip key={option} isLocked={isLocked}>
                  <ChoiceChip
                    selected={displayedPerilakuBerisiko.includes(option)}
                    disabled={isLocked}
                    onToggle={() => togglePerilakuBerisiko(option)}
                  >
                    {option}
                  </ChoiceChip>
                </LockedChoiceTooltip>
              ))}
            </ChoiceChipGroup>

            {queueId && category ? (
              <RiwayatDataAwalControls
                idPrefix="ar-riwayat-perilaku"
                isPersisted={isPersistedRiwayat}
                isEditing={isEditingRiwayat}
                isSaving={isSavingRiwayat}
                editLabel="Edit Riwayat"
                saveLabel="Simpan Riwayat"
                feedback={riwayatFeedback}
                onEdit={handleStartEditRiwayat}
                onCancel={handleCancelEditRiwayat}
                onSave={handleSaveRiwayat}
              />
            ) : null}
          </div>
        </FormField>
      </FormSection>

      {/* ================================================================
       * Section 1 — Waktu ke Posyandu
       * (K2_AnakRemaja.md §Section 1)
       * ================================================================ */}
      <FormSection title="Section 1">
        <FormField>
          {/*
           * 1. Waktu ke Posyandu
           *
           * - Diisi manual menggunakan Date picker.
           * - Format: tanggal/bulan/tahun (browser native date input, `type="date"`).
           * - Nilai default: hari ini (today).
           * - Tanggal masa depan dilarang; nilai maksimum: hari ini.
           * - Representasi UI dari riwayat_pendaftaran.waktu_daftar.
           *   (K2_AnakRemaja.md §Section 1 poin 1)
           */}
          <div className="grid gap-1.5 w-full text-sm font-medium text-foreground">
            <div className="flex items-center justify-between gap-3 w-full">
              <label htmlFor="waktu-ke-posyandu">
                1. Waktu ke Posyandu
              </label>
              <Badge data-badge="auto-fill" variant="info" className="text-[10px] font-bold text-black">
                Terisi Otomatis
              </Badge>
            </div>
            <div className="max-w-xs space-y-1.5">
              <DatepickerDMY
                id="waktu-ke-posyandu"
                disabled
                value={waktuKePosyandu}
                max={todayIso}
                onChange={(newVal) => setWaktuKePosyandu(newVal)}
                placeholder="Pilih tanggal kunjungan..."
                ariaLabel="Waktu ke Posyandu (tanggal/bulan/tahun)"
              />
              <p className="text-xs text-muted-foreground font-normal">
                Terisi otomatis dengan tanggal hari ini
              </p>
            </div>
          </div>
        </FormField>
      </FormSection>

      {/* ================================================================
       * Section 2 — Antropometri: BB, TB, IMT
       * (K2_AnakRemaja.md §Section 2)
       * ================================================================ */}
      <FormSection title="Section 2">
        {/*
         * 1. Berat Badan
         * - Number Input, suffix "kg".
         * (K2_AnakRemaja.md §Section 2 poin 1)
         */}
        <FormField>
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            1. Berat Badan
            <div className="flex items-center gap-2">
              <Input
                id="berat-badan"
                type="number"
                min={0}
                step="any"
                value={beratBadan}
                onChange={(e) => handleBeratBadanChange(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 50"
              />
              <span className="shrink-0 text-sm text-muted-foreground">kg</span>
            </div>
          </label>
        </FormField>

        {/*
         * 2. Tinggi Badan
         * - Number Input, suffix "cm".
         * (K2_AnakRemaja.md §Section 2 poin 2)
         */}
        <FormField>
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            2. Tinggi Badan
            <div className="flex items-center gap-2">
              <Input
                id="tinggi-badan"
                type="number"
                min={0}
                step="any"
                value={tinggiBadan}
                onChange={(e) => handleTinggiBadanChange(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 165"
              />
              <span className="shrink-0 text-sm text-muted-foreground">cm</span>
            </div>
          </label>
        </FormField>

        {/*
         * 3. IMT (Indeks Massa Tubuh)
         *
         * - Dihitung otomatis: BB / (TB/100)^2
         * - Kalkulasi setelah BB dan TB keduanya > 0.
         * - Hasil dibulatkan 1-2 angka di belakang koma.
         * - Auto-select Choice Chips berdasarkan rentang IMT.
         * - Manual override via Pop-Up Dialog "LAKUKAN PERUBAHAN OPSI?".
         * - Jika BB/TB dikosongkan: clear IMT, deselect chips.
         * - Override tidak mereset BB/TB.
         * (K2_AnakRemaja.md §Section 2 poin 3)
         */}
        <FormField>
          <div id="field-imt" className="grid gap-3">
            {/* Tampilkan nilai IMT yang dihitung otomatis (read-only display) */}
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">3. IMT (Indeks Massa Tubuh)</span>
              <div className="flex items-center gap-2">
                <Input
                  id="imt-display"
                  type="text"
                  readOnly
                  aria-readonly="true"
                  value={imtOtomatis !== null ? String(imtOtomatis) : ""}
                  placeholder="Dihitung otomatis"
                  className="flex-1 bg-muted text-muted-foreground cursor-not-allowed"
                />
                <span className="shrink-0 text-sm text-muted-foreground">kg/m²</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Dihitung otomatis dari Berat Badan dan Tinggi Badan.
              </p>
            </div>

            {/*
             * Choice Chips IMT — single-select, auto-select, manual override
             * via AutoFillField (Pop-Up Dialog "LAKUKAN PERUBAHAN OPSI?").
             * Field otomatis berada dalam kondisi locked/read-only;
             * perubahan dilakukan melalui dialog konfirmasi.
             * (K2_AnakRemaja.md §Section 2 poin 3 — Manual Override)
             */}
            <AutoFillField
              label="Klasifikasi IMT"
              isOverridden={imtIsOverridden}
              onOverrideConfirm={() => setImtIsOverridden(true)}
              onManualChange={() => setImtIsOverridden(true)}
              allowOverride={imtOtomatis !== null}
            >
              {({ isEditable }) => (
                <ChoiceChipGroup label="Klasifikasi IMT">
                  {IMT_CHIPS.map((chip) => (
                    <ChoiceChip
                      key={chip}
                      selected={imtKlasifikasi === chip}
                      onToggle={() => {
                        // Hanya boleh diubah jika field editable (sudah melewati
                        // konfirmasi dialog manual override).
                        if (isEditable) {
                          setImtKlasifikasi((prev) =>
                            prev === chip ? null : chip
                          );
                        }
                      }}
                      disabled={!isEditable && imtOtomatis !== null}
                    >
                      {chip}
                    </ChoiceChip>
                  ))}
                </ChoiceChipGroup>
              )}
            </AutoFillField>
          </div>
        </FormField>
      </FormSection>

      {/* ================================================================
       * Section 3
       * (K2_AnakRemaja.md §Section 3)
       * ================================================================ */}
      <FormSection title="Section 3">
        {/* 1. Lingkar Perut */}
        <FormField>
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            1. Lingkar Perut
            <div className="flex items-center gap-2">
              <Input
                id="lingkar-perut"
                type="number"
                min={0}
                step="any"
                value={lingkarPerut}
                onChange={(e) => setLingkarPerut(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 70"
              />
              <span className="shrink-0 text-sm text-muted-foreground">cm</span>
            </div>
          </label>
        </FormField>

        {/* 2. Sistole/Diastole & 3. Tekanan Darah */}
        <FormField>
          <div className="grid gap-3">
            <span className="text-sm font-medium text-foreground">
              2. Sistole/Diastole
            </span>
            <div className="flex items-center gap-2">
              <Input
                id="sistole"
                type="number"
                min={0}
                step="1"
                placeholder="Contoh: 120"
                value={sistole}
                onChange={(e) => handleSistoleChange(e.target.value)}
                className="flex-1"
              />
              <span className="text-muted-foreground font-medium">/</span>
              <Input
                id="diastole"
                type="number"
                min={0}
                step="1"
                placeholder="Contoh: 80"
                value={diastole}
                onChange={(e) => handleDiastoleChange(e.target.value)}
                className="flex-1"
              />
              <span className="shrink-0 text-sm text-muted-foreground">mmHg</span>
            </div>
            <HelperText>
              Rendah (R): &lt;90 / &lt;50 | Normal (N): 90–119 / 50–89 | Tinggi (T): ≥120 / ≥90
            </HelperText>

            <div className="grid gap-1.5 mt-2">
              <span className="text-sm font-medium text-foreground">
                3. Tekanan Darah
              </span>
              <p className="text-xs text-muted-foreground">
                Terpilih otomatis berdasarkan sistole/diastole. Dapat diubah atau dibatalkan secara fleksibel.
              </p>
              <ChoiceChipGroup label="Tekanan Darah">
                {TEKANAN_DARAH_OPTIONS.map((chip) => (
                  <ChoiceChip
                    key={chip}
                    selected={tekananDarah === chip}
                    onToggle={() =>
                      setTekananDarah((prev) => (prev === chip ? null : chip))
                    }
                  >
                    {chip}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </div>
        </FormField>

        {/* 4. Kadar Gula Darah */}
        <FormField>
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            4. Kadar Gula Darah
            <div className="flex items-center gap-2">
              <Input
                id="kadar-gula-darah"
                type="number"
                min={0}
                step="any"
                value={kadarGulaDarah}
                onChange={(e) => setKadarGulaDarah(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 100"
              />
              <span className="shrink-0 text-sm text-muted-foreground">mg/dL</span>
            </div>
          </label>
        </FormField>

        {/* 5. Gula Darah */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              5. Gula Darah
            </span>
            <ChoiceChipGroup label="Gula Darah">
              {(["Rendah (R)", "Normal (N)", "Tinggi (T)"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={gulaDarah === chip}
                  onToggle={() =>
                    setGulaDarah((prev) => (prev === chip ? null : chip))
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>
      </FormSection>

      {/* ================================================================
       * Section 4 — Pemeriksaan Kadar Hb & Anemia
       * (K2_AnakRemaja.md §Section 4)
       * Berlaku untuk seluruh usia 6–17 tahun, semua jenis kelamin.
       * ================================================================ */}
      <FormSection title="Section 4">
        {/* Helper text & Indikator rujukan */}
        <FormField>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3">
            <HelperText>
              Jika anemia dipilih &quot;Ya&quot;, maka hasil pemeriksaan Hb menunjukkan anemia perlu tatalaksana oleh tenaga kesehatan puskesmas sesuai Juknis Penjaringan Kesehatan dan Pemeriksaan Berkala.
            </HelperText>
            <div data-referral-indicator="section-4" className="flex items-center gap-2 shrink-0">
              <div
                className={`w-3 h-3 rounded-full ${isSection4WajibRujuk ? "bg-red-500" : "bg-green-500"}`}
              />
              <span className="text-xs font-bold text-foreground">
                {isSection4WajibRujuk ? "Wajib Rujuk!" : "Tidak Wajib Rujuk"}
              </span>
            </div>
          </div>
        </FormField>

        {/* 1. Kadar Hb */}
        <FormField>
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            1. Kadar Hb
            <div className="flex items-center gap-2">
              <Input
                id="kadar-hb"
                type="number"
                min={0}
                step="any"
                value={kadarHb}
                onChange={(e) => handleKadarHbChange(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 12"
              />
              <span className="shrink-0 text-sm text-muted-foreground">g/dL</span>
            </div>
          </label>
        </FormField>

        {/* 2. Anemia */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Anemia
            </span>
            <ChoiceChipGroup label="Anemia">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={anemia === chip}
                  onToggle={() =>
                    setAnemia((prev) => (prev === chip ? null : chip))
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>

            {/* Teks Referensi Mini dari evaluasi sebelumnya (jika ada) */}
            {catatanEvaluasiSebelumnya ? (
              <p className="mt-2 text-sm font-medium italic text-muted-foreground">
                {catatanEvaluasiSebelumnya}
              </p>
            ) : null}
          </div>
        </FormField>
      </FormSection>

      {/* ================================================================
       * Section 5
       * (K2_AnakRemaja.md §Section 5)
       * ================================================================ */}
      <FormSection title="Section 5">
        {/* Helper text & Indikator rujukan */}
        <FormField>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3">
            <HelperText>
              Jika 2 gejala terpenuhi, maka sasaran wajib rujuk.
            </HelperText>
            <div data-referral-indicator="section-5" className="flex items-center gap-2 shrink-0">
              <div
                className={`w-3 h-3 rounded-full ${isSection5WajibRujuk ? "bg-red-500" : "bg-green-500"}`}
              />
              <span className="text-xs font-bold text-foreground">
                {isSection5WajibRujuk ? "Wajib Rujuk!" : "Tidak Wajib Rujuk"}
              </span>
            </div>
          </div>
        </FormField>

        {/* 1. Batuk terus menerus */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Batuk terus menerus
            </span>
            <ChoiceChipGroup label="Batuk terus menerus">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={batukTerusMenerus === chip}
                  onToggle={() =>
                    setBatukTerusMenerus((prev) =>
                      prev === chip ? null : chip
                    )
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 2. Demam lebih dari ≥2 minggu */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Demam lebih dari ≥2 minggu
            </span>
            <ChoiceChipGroup label="Demam lebih dari ≥2 minggu">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={demamLebihDari2Minggu === chip}
                  onToggle={() =>
                    setDemamLebihDari2Minggu((prev) =>
                      prev === chip ? null : chip
                    )
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut
            </span>
            <ChoiceChipGroup label="Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={beratBadanTidakNaikTurun === chip}
                  onToggle={() =>
                    setBeratBadanTidakNaikTurun((prev) =>
                      prev === chip ? null : chip
                    )
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 4. Kontak erat dengan Pasien TBC */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              4. Kontak erat dengan Pasien TBC
            </span>
            <ChoiceChipGroup label="Kontak erat dengan Pasien TBC">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={kontakEratTbc === chip}
                  onToggle={() =>
                    setKontakEratTbc((prev) => (prev === chip ? null : chip))
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>
      </FormSection>

      {/* ================================================================
       * Section 6
       * (K2_AnakRemaja.md §Section 6)
       * ================================================================ */}
      <FormSection title="Section 6">
        {/* Helper text & Indikator rujukan */}
        <FormField>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3">
            <HelperText>
              Jika teridentifikasi minimal 1 masalah atau perilaku berisiko, maka sasaran wajib rujuk.
            </HelperText>
            <div data-referral-indicator="section-6" className="flex items-center gap-2 shrink-0">
              <div
                className={`w-3 h-3 rounded-full ${isSection6WajibRujuk ? "bg-red-500" : "bg-green-500"}`}
              />
              <span className="text-xs font-bold text-foreground">
                {isSection6WajibRujuk ? "Wajib Rujuk!" : "Tidak Wajib Rujuk"}
              </span>
            </div>
          </div>
        </FormField>

        {/* 1. Home */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Memiliki masalah di dalam rumah (Home). Apakah kamu merasa nyaman di rumah?
            </span>
            <ChoiceChipGroup label="Home">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={home === chip}
                  onToggle={() =>
                    setHome((prev) => (prev === chip ? null : chip))
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 2. Education/ Employment */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Memiliki Masalah dengan Pendidikan atau Pekerjaan (Education/ Employment). Apakah kamu merasa ada beban di sekolah?
            </span>
            <ChoiceChipGroup label="Education/ Employment">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={education === chip}
                  onToggle={() =>
                    setEducation((prev) => (prev === chip ? null : chip))
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 3. Eating */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              3. Memiliki Masalah Dengan Pola Makan (Eating). Apakah ada yang kamu suka atau tidak suka pada tubuhmu?
            </span>
            <ChoiceChipGroup label="Eating">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={eating === chip}
                  onToggle={() =>
                    setEating((prev) => (prev === chip ? null : chip))
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 4. Activity */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              4. Memiliki Masalah dengan Aktivitas (Activity). Apakah kamu mempunyai teman diluar grupmu?
            </span>
            <ChoiceChipGroup label="Activity">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={activity === chip}
                  onToggle={() =>
                    setActivity((prev) => (prev === chip ? null : chip))
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 5. Drugs */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              5. Memiliki masalah dengan obat-obatan (Drugs). Apakah kamu pernah mengonsumsi rokok/alkohol atau obat-obatan (narkoba)?
            </span>
            <ChoiceChipGroup label="Drugs">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={drugs === chip}
                  onToggle={() =>
                    setDrugs((prev) => (prev === chip ? null : chip))
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 6. Sexuality */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              6. Memiliki Masalah dengan kesehatan seksual (Sexuality). Apakah kamu pernah melakukan hubungan seksual dengan laki-laki/perempuan?
            </span>
            <ChoiceChipGroup label="Sexuality">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={sexuality === chip}
                  onToggle={() =>
                    setSexuality((prev) => (prev === chip ? null : chip))
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 7. Self Image */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              7. Memiliki Masalah dengan Keamanan (Self Image). Apakah kamu merasa tidak aman di rumah/lingkungan sekolah/di masyarakat/ dijalan?
            </span>
            <ChoiceChipGroup label="Self Image">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={selfImage === chip}
                  onToggle={() =>
                    setSelfImage((prev) => (prev === chip ? null : chip))
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 8. Safety */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              8. Memiliki keinginan bunuh diri/depresi (Safety). Apakah kamu pernah merasa ingin bunuh diri?
            </span>
            <ChoiceChipGroup label="Safety">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={safety === chip}
                  onToggle={() =>
                    setSafety((prev) => (prev === chip ? null : chip))
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>
      </FormSection>

      {/* ================================================================
       * Section 7
       * (K2_AnakRemaja.md §Section 7)
       * ================================================================ */}
      <FormSection title="Section 7">
        {/* 1. Edukasi */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Edukasi
            </span>
            <ChoiceChipGroup id="field-edukasi" label="Edukasi">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={edukasi === chip}
                  onToggle={() => {
                    setEdukasi((prev) => {
                      if (prev === chip) {
                        setKeteranganEdukasi("");
                        return null;
                      }
                      setKeteranganEdukasi("");
                      return chip;
                    });
                  }}
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {edukasi === "Ya" && (
          <FormField>
            <label className="grid gap-1.5 text-sm font-medium text-foreground">
              Tulis Edukasi yang Diberikan
              <Textarea
                id="keterangan-edukasi-ya"
                value={keteranganEdukasi}
                onChange={(e) => setKeteranganEdukasi(e.target.value)}
                placeholder="Tulis edukasi yang diberikan..."
                rows={3}
              />
              <HelperText>Tulis edukasi yang diberikan</HelperText>
            </label>
          </FormField>
        )}

        {edukasi === "Tidak" && (
          <FormField>
            <label className="grid gap-1.5 text-sm font-medium text-foreground">
              Alasan Tidak Diberikan Edukasi
              <Textarea
                id="keterangan-edukasi-tidak"
                value={keteranganEdukasi}
                onChange={(e) => setKeteranganEdukasi(e.target.value)}
                placeholder="Tulis alasan mengapa tidak diberikan edukasi..."
                rows={3}
              />
              <HelperText>Tulis alasan mengapa tidak diberikan edukasi</HelperText>
            </label>
          </FormField>
        )}

        {/* 2. Rujuk */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Rujuk
            </span>
            <ChoiceChipGroup id="field-rujuk" label="Rujuk">
              {(["Ya", "Tidak"] as const).map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={rujuk === chip}
                  onToggle={() => {
                    setRujuk((prev) => {
                      if (prev === chip) {
                        setKeteranganRujuk("");
                        return null;
                      }
                      setKeteranganRujuk("");
                      return chip;
                    });
                  }}
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {rujuk === "Ya" && (
          <FormField>
            <label className="grid gap-1.5 text-sm font-medium text-foreground">
              Tulis Rujukan yang Diberikan
              <Textarea
                id="keterangan-rujuk-ya"
                value={keteranganRujuk}
                onChange={(e) => setKeteranganRujuk(e.target.value)}
                placeholder="Tulis rujukan yang diberikan..."
                rows={3}
              />
              <HelperText>Tulis rujukan yang diberikan</HelperText>
            </label>
          </FormField>
        )}

        {rujuk === "Tidak" && (
          <FormField>
            <label className="grid gap-1.5 text-sm font-medium text-foreground">
              Alasan/Keterangan (opsional)
              <Textarea
                id="keterangan-rujuk-tidak"
                value={keteranganRujuk}
                onChange={(e) => setKeteranganRujuk(e.target.value)}
                placeholder="Alasan/Keterangan (opsional)..."
                rows={3}
              />
              <HelperText>Alasan/Keterangan (opsional)</HelperText>
            </label>
          </FormField>
        )}
      </FormSection>
    </div>
  );
}
