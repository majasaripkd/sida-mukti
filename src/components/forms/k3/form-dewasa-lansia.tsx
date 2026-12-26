"use client";

import { useEffect, useMemo, useState } from "react";
import { Lock } from "lucide-react";

import { AutoFillField } from "@/components/ui/auto-fill-field";
import { Badge } from "@/components/ui/badge";
import { ChoiceChip, ChoiceChipGroup } from "@/components/ui/choice-chip";
import { FormField, FormSection } from "@/components/ui/form-section";
import { HelperText } from "@/components/ui/helper-text";
import { Input } from "@/components/ui/input";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import { Textarea } from "@/components/ui/textarea";
import { cn, formatJenisKelamin, formatStatusPernikahan, getTodayJakartaDateString } from "@/lib/utils";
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
import {
  RIWAYAT_KELUARGA_PENYAKIT_K3_OPTIONS,
  type RiwayatKeluargaPenyakitK3Option,
  RIWAYAT_DIRI_SENDIRI_K3_OPTIONS,
  type RiwayatDiriSendiriK3Option,
  IMT_KLASIFIKASI_K3_OPTIONS,
  type ImtKlasifikasiK3Option,
  hitungImtK3,
  klasifikasiImtK3,
  TEKANAN_DARAH_KLASIFIKASI_K3_OPTIONS,
  type TekananDarahKlasifikasiK3Option,
  GULA_DARAH_K3_OPTIONS,
  type GulaDarahK3Option,
  TES_FUNGSI_INDERA_K3_OPTIONS,
  type TesFungsiInderaK3Option,
  klasifikasiTekananDarahK3,
  evaluasiIndikatorSection3DewasaLansia,
  PUMA_JENIS_KELAMIN_OPTIONS,
  PUMA_USIA_OPTIONS,
  PUMA_MEROKOK_OPTIONS,
  PUMA_YA_TIDAK_OPTIONS,
  getChipPumaJenisKelamin,
  getChipPumaUsia,
  hitungSkorPumaK3,
  getKategoriPumaK3,
  evaluasiIndikatorSection5DewasaLansia,
  GEJALA_TBC_K3_OPTIONS,
  evaluasiIndikatorSection6DewasaLansia,
  KONTRASEPSI_K3_OPTIONS,
  EDUKASI_RUJUK_K3_OPTIONS,
} from "@/lib/validations/k3-dewasa-lansia";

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

// ─── Perilaku Berisiko Diri Sendiri — Items & Helpers ─────────────────────────
const PERILAKU_BERISIKO_ITEMS = [
  {
    key: "merokok",
    label: "Merokok",
    legacyLabel: "Merokok (YA/TIDAK)",
  },
  {
    key: "konsumsi_tinggi_gula",
    label: "Konsumsi Tinggi Gula",
    legacyLabel: "Konsumsi Tinggi Gula (YA/TIDAK)",
  },
  {
    key: "konsumsi_tinggi_garam",
    label: "Konsumsi Tinggi Garam",
    legacyLabel: "Konsumsi Tinggi Garam (YA/TIDAK)",
  },
  {
    key: "konsumsi_tinggi_lemak",
    label: "Konsumsi Tinggi Lemak",
    legacyLabel: "Konsumsi Tinggi Lemak (YA/TIDAK)",
  },
] as const;

type PerilakuBerisikoKey = (typeof PERILAKU_BERISIKO_ITEMS)[number]["key"];
type YaTidakChoice = "YA" | "TIDAK";

function parseInitialPerilakuBerisiko(
  rawValues: string[] | null | undefined,
): Record<PerilakuBerisikoKey, YaTidakChoice | null> {
  const result: Record<PerilakuBerisikoKey, YaTidakChoice | null> = {
    merokok: null,
    konsumsi_tinggi_gula: null,
    konsumsi_tinggi_garam: null,
    konsumsi_tinggi_lemak: null,
  };

  if (!rawValues || !Array.isArray(rawValues)) return result;

  for (const item of PERILAKU_BERISIKO_ITEMS) {
    for (const v of rawValues) {
      if (typeof v !== "string") continue;
      const trimmed = v.trim();

      if (
        trimmed === `${item.label} (YA)` ||
        trimmed === `${item.label}: YA` ||
        trimmed === `${item.label} - YA` ||
        trimmed === `${item.label} (Ya)` ||
        trimmed === `${item.label}: Ya` ||
        trimmed === `${item.label} - Ya` ||
        trimmed === item.legacyLabel ||
        trimmed === item.label
      ) {
        result[item.key] = "YA";
        break;
      } else if (
        trimmed === `${item.label} (TIDAK)` ||
        trimmed === `${item.label}: TIDAK` ||
        trimmed === `${item.label} - TIDAK` ||
        trimmed === `${item.label} (Tidak)` ||
        trimmed === `${item.label}: Tidak` ||
        trimmed === `${item.label} - Tidak`
      ) {
        result[item.key] = "TIDAK";
        break;
      }
    }
  }

  return result;
}

function serializePerilakuBerisiko(
  state: Record<PerilakuBerisikoKey, YaTidakChoice | null>,
): string[] {
  const result: string[] = [];
  for (const item of PERILAKU_BERISIKO_ITEMS) {
    const val = state[item.key];
    if (val) {
      result.push(`${item.label} (${val})`);
    }
  }
  return result;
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

export interface FormDewasaLansiaProps {
  queueId?: string;
  category?: QueueCategory;
  /**
   * Data identitas warga dari master_warga.
   */
  nama?: string;
  nik?: string;
  tanggalLahir?: string;
  rtRw?: string;
  noHp?: string | null;

  /**
   * Usia saat ini dari master_warga.
   * Wajib di-snapshot ke payload_jawaban saat Simpan agar nilai permanen.
   * (K3_DewasaLansia.md §Identitas – Usia)
   */
  usia: number;
  jenisKelamin: string;
  /**
   * Status pernikahan dari master_warga.
   * (K3_DewasaLansia.md §Identitas – Status Pernikahan)
   */
  statusPernikahan?: string | null;
  /**
   * Data Riwayat Keluarga (Penyakit) dari kunjungan pertama.
   * null = belum pernah diisi (kunjungan pertama); non-null = sudah diisi (terkunci).
   */
  riwayatKeluargaPenyakit: string[] | null;
  /**
   * Data Riwayat Diri Sendiri dari kunjungan pertama.
   * null = belum pernah diisi (kunjungan pertama); non-null = sudah diisi (terkunci).
   */
  riwayatDiriSendiri: string[] | null;
  /**
   * Data Perilaku Berisiko Diri Sendiri dari kunjungan pertama.
   * null = belum pernah diisi (kunjungan pertama); non-null = sudah diisi (terkunci).
   */
  perilakuBerisikoDiriSendiri: string[] | null;
  /** Draf jawaban tersimpan dari Local Storage (jika ada). */
  draftAnswers?: Record<string, unknown> | null;
  /** Callback untuk sinkronisasi payload jawaban ke parent screening gate. */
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
}

/**
 * Form Skrining K3 - Dewasa/Lansia
 * (K3_DewasaLansia.md §Identitas, §Section 1, §Section 2, §Section 3, §Section 4)
 *
 * Mengimplementasikan:
 * - Identitas: Pengisian manual 1x pada kunjungan pertama untuk Riwayat dan Perilaku.
 * - Section 1: Waktu ke Posyandu (Date picker, default hari ini, max hari ini).
 * - Section 2: Antropometri (Berat Badan [kg], Tinggi Badan [cm], IMT [kg/m²] otomatis,
 *   klasifikasi Choice Chips otomatis dengan manual override pop-up dialog "LAKUKAN PERUBAHAN OPSI?",
 *   serta pembersihan seketika/deselection saat input BB/TB dikosongkan).
 * - Section 3: Lingkar Perut, Sistole/Diastole (auto-klasifikasi Tekanan Darah dengan
 *   hierarki risiko tertinggi), Gula Darah, serta Indikator Rujuk otomatis.
 * - Section 4: Tes Hitungan Jari Tangan (Mata Kanan & Kiri), Tes Berbisik
 *   (Telinga Kanan & Kiri) — Choice Chips horizontal, single-select.
 */
export function FormDewasaLansia(props: Readonly<FormDewasaLansiaProps>) {
  const {
    queueId,
    category,
    nama = "",
    nik = "",
    tanggalLahir = "",
    rtRw = "",
    noHp: initialNoHp = null,
    usia,
    jenisKelamin,
    statusPernikahan = null,
    riwayatKeluargaPenyakit: initialRiwayatKeluargaPenyakit,
    riwayatDiriSendiri: initialRiwayatDiriSendiri,
    perilakuBerisikoDiriSendiri: initialPerilakuBerisikoDiriSendiri,
    draftAnswers,
    onPayloadChange,
    onEditStateChange,
    onRiwayatDataAwalSaved,
    onRequirePetugas,
  } = props;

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

  // State lokal tersimpan agar UI langsung terbarui meski dirender tanpa callback parent
  const [savedRiwayatKeluarga, setSavedRiwayatKeluarga] = useState<string[] | null>(
    initialRiwayatKeluargaPenyakit,
  );
  const [savedRiwayatDiri, setSavedRiwayatDiri] = useState<string[] | null>(
    initialRiwayatDiriSendiri,
  );
  const [savedPerilakuBerisiko, setSavedPerilakuBerisiko] = useState<string[] | null>(
    initialPerilakuBerisikoDiriSendiri,
  );

  // Mode edit dinamis untuk blok Riwayat & Perilaku K3 (berbagi dengan Form AKS)
  const [isEditingRiwayat, setIsEditingRiwayat] = useState(false);
  const [isSavingRiwayat, setIsSavingRiwayat] = useState(false);
  const [riwayatFeedback, setRiwayatFeedback] = useState<RiwayatDataAwalFeedback | null>(null);

  // Sinkronisasi dari parent props (mis. saat diubah dari Form AKS) ketika tidak sedang mengedit
  useEffect(() => {
    if (!isEditingRiwayat) {
      setSavedRiwayatKeluarga(initialRiwayatKeluargaPenyakit);
      setSavedRiwayatDiri(initialRiwayatDiriSendiri);
      setSavedPerilakuBerisiko(initialPerilakuBerisikoDiriSendiri);
    }
  }, [
    isEditingRiwayat,
    initialRiwayatKeluargaPenyakit,
    initialRiwayatDiriSendiri,
    initialPerilakuBerisikoDiriSendiri,
  ]);

  // Bersihkan status edit ketika komponen di-unmount agar gate tidak tertahan
  useEffect(() => {
    return () => {
      onEditStateChange?.("K3_RIWAYAT_PERILAKU", false);
    };
  }, [onEditStateChange]);

  const isPersistedRiwayat =
    savedRiwayatKeluarga !== null ||
    savedRiwayatDiri !== null ||
    savedPerilakuBerisiko !== null;

  // Terkunci default pada kunjungan ke-2+; terbuka saat kunjungan ke-1 atau mode Edit aktif
  const isLocked = isPersistedRiwayat && !isEditingRiwayat;

  // State input aktif (kunjungan ke-1 atau saat mode Edit aktif)
  const [riwayatKeluarga, setRiwayatKeluarga] = useState<
    RiwayatKeluargaPenyakitK3Option[]
  >(() =>
    isPersistedRiwayat
      ? ((initialRiwayatKeluargaPenyakit ?? []) as RiwayatKeluargaPenyakitK3Option[])
      : ((draftAnswers?.riwayat_keluarga_penyakit as RiwayatKeluargaPenyakitK3Option[]) ?? []),
  );
  const [riwayatDiri, setRiwayatDiri] = useState<RiwayatDiriSendiriK3Option[]>(() =>
    isPersistedRiwayat
      ? ((initialRiwayatDiriSendiri ?? []) as RiwayatDiriSendiriK3Option[])
      : ((draftAnswers?.riwayat_diri_sendiri as RiwayatDiriSendiriK3Option[]) ?? []),
  );
  const [perilakuBerisikoState, setPerilakuBerisikoState] = useState<
    Record<PerilakuBerisikoKey, YaTidakChoice | null>
  >(() => {
    if (
      !isPersistedRiwayat &&
      draftAnswers?.perilaku_berisiko_diri_sendiri &&
      Array.isArray(draftAnswers.perilaku_berisiko_diri_sendiri)
    ) {
      return parseInitialPerilakuBerisiko(draftAnswers.perilaku_berisiko_diri_sendiri as string[]);
    }
    return parseInitialPerilakuBerisiko(initialPerilakuBerisikoDiriSendiri);
  });

  function handleStartEditRiwayat() {
    setRiwayatKeluarga(
      ((savedRiwayatKeluarga ?? []) as RiwayatKeluargaPenyakitK3Option[]).slice(),
    );
    setRiwayatDiri(
      ((savedRiwayatDiri ?? []) as RiwayatDiriSendiriK3Option[]).slice(),
    );
    setPerilakuBerisikoState(parseInitialPerilakuBerisiko(savedPerilakuBerisiko));
    setRiwayatFeedback(null);
    setIsEditingRiwayat(true);
    onEditStateChange?.("K3_RIWAYAT_PERILAKU", true);
  }

  function handleCancelEditRiwayat() {
    setRiwayatKeluarga(
      ((savedRiwayatKeluarga ?? []) as RiwayatKeluargaPenyakitK3Option[]).slice(),
    );
    setRiwayatDiri(
      ((savedRiwayatDiri ?? []) as RiwayatDiriSendiriK3Option[]).slice(),
    );
    setPerilakuBerisikoState(parseInitialPerilakuBerisiko(savedPerilakuBerisiko));
    setRiwayatFeedback(null);
    setIsEditingRiwayat(false);
    onEditStateChange?.("K3_RIWAYAT_PERILAKU", false);
  }

  async function handleSaveRiwayat() {
    if (!queueId || !category || isSavingRiwayat) return;
    setIsSavingRiwayat(true);
    setRiwayatFeedback(null);

    const payloadPerilaku = serializePerilakuBerisiko(perilakuBerisikoState) as Array<
      | "Merokok (YA)"
      | "Merokok (TIDAK)"
      | "Konsumsi Tinggi Gula (YA)"
      | "Konsumsi Tinggi Gula (TIDAK)"
      | "Konsumsi Tinggi Garam (YA)"
      | "Konsumsi Tinggi Garam (TIDAK)"
      | "Konsumsi Tinggi Lemak (YA)"
      | "Konsumsi Tinggi Lemak (TIDAK)"
    >;

    const result = await saveRiwayatDataAwalClient(queueId, {
      category: "KLUSTER_3",
      blok: "K3_RIWAYAT_PERILAKU",
      data: {
        riwayat_keluarga_penyakit: riwayatKeluarga,
        riwayat_diri_sendiri: riwayatDiri,
        perilaku_berisiko_diri_sendiri: payloadPerilaku,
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

    if (result.payload.blok === "K3_RIWAYAT_PERILAKU") {
      setSavedRiwayatKeluarga(result.payload.data.riwayat_keluarga_penyakit);
      setSavedRiwayatDiri(result.payload.data.riwayat_diri_sendiri);
      setSavedPerilakuBerisiko(result.payload.data.perilaku_berisiko_diri_sendiri);
      onRiwayatDataAwalSaved?.(result.payload);
    }

    setIsEditingRiwayat(false);
    onEditStateChange?.("K3_RIWAYAT_PERILAKU", false);
    setRiwayatFeedback({
      type: "success",
      message: "Riwayat penyakit dan perilaku berisiko berhasil disimpan.",
    });
  }

  // ─── State Section 1 ───────────────────────────────────────────────────────
  // Waktu ke Posyandu: representasi UI dari riwayat_pendaftaran.waktu_daftar.
  // Default: hari ini; nilai maksimum yang diperbolehkan: hari ini (masa depan dilarang).
  // (K3_DewasaLansia.md §Section 1)
  const todayIso = getTodayJakartaDateString();
  const [waktuKePosyandu, setWaktuKePosyandu] = useState<string>(
    () => (typeof draftAnswers?.waktu_ke_posyandu === "string" ? draftAnswers.waktu_ke_posyandu : todayIso)
  );

  // ─── State Section 2 ───────────────────────────────────────────────────────
  // Berat Badan dan Tinggi Badan sebagai string agar input kosong (backspace)
  // dapat terdeteksi secara akurat dan angka desimal tidak hilang.
  // (K3_DewasaLansia.md §Section 2)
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

  // Pilihan IMT saat ini: dari kalkulasi otomatis atau manual override.
  const [imtKlasifikasi, setImtKlasifikasi] =
    useState<ImtKlasifikasiK3Option | null>(
      () => (draftAnswers?.imt_klasifikasi as ImtKlasifikasiK3Option) ?? null
    );

  // Audit manual override: apakah kader sudah melakukan perubahan manual.
  const [imtIsOverridden, setImtIsOverridden] = useState<boolean>(
    () => Boolean(draftAnswers?.imt_is_overridden)
  );

  // ─── State Section 3 ───────────────────────────────────────────────────────
  // Lingkar Perut, Sistole/Diastole, Tekanan Darah (auto), Gula Darah.
  // (K3_DewasaLansia.md §Section 3)
  const [lingkarPerut, setLingkarPerut] = useState<string>(
    () => (draftAnswers?.lingkar_perut != null ? String(draftAnswers.lingkar_perut) : "")
  );
  const [sistole, setSistole] = useState<string>(
    () => (draftAnswers?.sistole != null ? String(draftAnswers.sistole) : "")
  );
  const [diastole, setDiastole] = useState<string>(
    () => (draftAnswers?.diastole != null ? String(draftAnswers.diastole) : "")
  );

  // Klasifikasi Tekanan Darah: dihitung otomatis dari Sistole & Diastole.
  // null = belum terhitung / salah satu atau kedua field kosong.
  const [tekananDarah, setTekananDarah] =
    useState<TekananDarahKlasifikasiK3Option | null>(
      () => {
        if (draftAnswers?.tekanan_darah) {
          return draftAnswers.tekanan_darah as TekananDarahKlasifikasiK3Option;
        }
        if (draftAnswers?.sistole != null && draftAnswers?.diastole != null) {
          return klasifikasiTekananDarahK3(draftAnswers.sistole as number, draftAnswers.diastole as number);
        }
        return null;
      }
    );

  // Kadar Gula Darah: Number Input, suffix "mg/dL".
  const [kadarGulaDarah, setKadarGulaDarah] = useState<string>(
    () => (draftAnswers?.kadar_gula_darah != null ? String(draftAnswers.kadar_gula_darah) : "")
  );

  // Gula Darah: Choice Chips horizontal (single-select), manual.
  const [gulaDarah, setGulaDarah] = useState<GulaDarahK3Option | null>(
    () => (draftAnswers?.gula_darah as GulaDarahK3Option) ?? null
  );

  // ─── State Section 4 ───────────────────────────────────────────────────────
  // 4 tes indera: Tes Hitungan Jari Tangan (Mata Kanan & Kiri) dan
  // Tes Berbisik (Telinga Kanan & Kiri).
  // (K3_DewasaLansia.md §Section 4)
  const [tesHitunganJariMataKanan, setTesHitunganJariMataKanan] =
    useState<TesFungsiInderaK3Option | null>(
      () => (draftAnswers?.tes_hitungan_jari_mata_kanan as TesFungsiInderaK3Option) ?? null
    );
  const [tesHitunganJariMataKiri, setTesHitunganJariMataKiri] =
    useState<TesFungsiInderaK3Option | null>(
      () => (draftAnswers?.tes_hitungan_jari_mata_kiri as TesFungsiInderaK3Option) ?? null
    );
  const [tesBerbisikTelingaKanan, setTesBerbisikTelingaKanan] =
    useState<TesFungsiInderaK3Option | null>(
      () => (draftAnswers?.tes_berbisik_telinga_kanan as TesFungsiInderaK3Option) ?? null
    );
  const [tesBerbisikTelingaKiri, setTesBerbisikTelingaKiri] =
    useState<TesFungsiInderaK3Option | null>(
      () => (draftAnswers?.tes_berbisik_telinga_kiri as TesFungsiInderaK3Option) ?? null
    );

  // ─── State Section 5: Kuesioner PUMA/PPOK ──────────────────────────────────
  // Aktif untuk semua usia (18 tahun ke atas).
  // (K3_DewasaLansia.md §Section 5)
  const chipJenisKelaminPuma = getChipPumaJenisKelamin(props.jenisKelamin);
  const chipUsiaPuma = getChipPumaUsia(props.usia);

  const [pumaJenisKelamin, setPumaJenisKelamin] = useState<string | null>(
    () => (draftAnswers?.puma_jenis_kelamin as string) ?? chipJenisKelaminPuma ?? null
  );
  const [pumaUsia, setPumaUsia] = useState<string | null>(
    () => (draftAnswers?.puma_usia as string) ?? chipUsiaPuma ?? null
  );
  const [pumaMerokok, setPumaMerokok] = useState<string | null>(
    () => (draftAnswers?.puma_merokok as string) ?? null
  );
  const [pumaNapasPendek, setPumaNapasPendek] = useState<string | null>(
    () => (draftAnswers?.puma_napas_pendek as string) ?? null
  );
  const [pumaDahak, setPumaDahak] = useState<string | null>(
    () => (draftAnswers?.puma_dahak as string) ?? null
  );
  const [pumaBatuk, setPumaBatuk] = useState<string | null>(
    () => (draftAnswers?.puma_batuk as string) ?? null
  );
  const [pumaSpirometri, setPumaSpirometri] = useState<string | null>(
    () => (draftAnswers?.puma_spirometri as string) ?? null
  );

  // Trigger Kondisi 1 — Merokok = "Tidak" (identifikasi teks/string "Tidak", bukan skor "0")
  const isMerokokTidak = pumaMerokok?.trim().startsWith("Tidak") ?? false;

  // Skor PUMA dihitung otomatis:
  // - Kondisi 1: Merokok = Tidak -> seketika dihitung dengan bobot pertanyaan 4–7 bernilai 0
  // - Kondisi 2: Perokok aktif -> menunggu seluruh pertanyaan 4–7 diisi lengkap
  // - Jika Merokok dibatalkan (deselect) atau direvisi ke perokok aktif, skor ter-reset
  const skorPuma = hitungSkorPumaK3({
    jenisKelamin: pumaJenisKelamin ?? props.jenisKelamin,
    usia: pumaUsia ?? props.usia,
    merokok: pumaMerokok,
    napasPendek: isMerokokTidak ? "Tidak = 0" : pumaNapasPendek,
    dahak: isMerokokTidak ? "Tidak = 0" : pumaDahak,
    batuk: isMerokokTidak ? "Tidak = 0" : pumaBatuk,
    spirometri: isMerokokTidak ? "Tidak = 0" : pumaSpirometri,
  });

  const kategoriPuma = getKategoriPumaK3(skorPuma);
  const isWajibRujukSection5 = evaluasiIndikatorSection5DewasaLansia(skorPuma);

  // ─── State Section 6: Skrining Gejala TBC ──────────────────────────────────
  // (K3_DewasaLansia.md §Section 6)
  const [batukTerusMenerus, setBatukTerusMenerus] = useState<string | null>(
    () => (draftAnswers?.batuk_terus_menerus as string) ?? null
  );
  const [demamLebih2Minggu, setDemamLebih2Minggu] = useState<string | null>(
    () => (draftAnswers?.demam_lebih_2_minggu as string) ?? null
  );
  const [bbTidakNaikTurun2Bulan, setBbTidakNaikTurun2Bulan] =
    useState<string | null>(
      () => (draftAnswers?.bb_tidak_naik_atau_turun_2_bulan as string) ?? null
    );
  const [kontakEratPasienTbc, setKontakEratPasienTbc] =
    useState<string | null>(
      () => (draftAnswers?.kontak_erat_pasien_tbc as string) ?? null
    );

  const isWajibRujukSection6 = evaluasiIndikatorSection6DewasaLansia({
    batuk_terus_menerus: batukTerusMenerus,
    demam_lebih_2_minggu: demamLebih2Minggu,
    bb_tidak_naik_atau_turun_2_bulan: bbTidakNaikTurun2Bulan,
    kontak_erat_pasien_tbc: kontakEratPasienTbc,
  });

  // ─── State Section 7: Kontrasepsi / KB ─────────────────────────────────────
  // Aktif untuk semua usia (18 tahun ke atas).
  // (K3_DewasaLansia.md §Section 7)
  const [usiaDewasaAlatKontrasepsi, setUsiaDewasaAlatKontrasepsi] =
    useState<string | null>(
      () => (draftAnswers?.alat_kontrasepsi as string) ?? null
    );

  // ─── State Section 8: Edukasi dan Rujuk ────────────────────────────────────
  // (K3_DewasaLansia.md §Section 8)
  const [edukasi, setEdukasi] = useState<string | null>(
    () => (draftAnswers?.edukasi as string) ?? null
  );
  const [keteranganEdukasi, setKeteranganEdukasi] = useState<string>(
    () => (typeof draftAnswers?.keterangan_edukasi === "string" ? draftAnswers.keterangan_edukasi : "")
  );
  const [rujuk, setRujuk] = useState<string | null>(
    () => (draftAnswers?.rujuk as string) ?? null
  );
  const [keteranganRujuk, setKeteranganRujuk] = useState<string>(
    () => (typeof draftAnswers?.keterangan_rujuk === "string" ? draftAnswers.keterangan_rujuk : "")
  );

  // ─── Evaluasi Indikator Rujuk Section 3 ──────────────────────────────────
  // Merah ("Wajib Rujuk!") jika Tekanan Darah === "Tinggi (T)" ATAU Gula Darah === "Tinggi (T)".
  // Hijau Daun Segar ("Tidak Wajib Rujuk") jika kriteria tidak terpenuhi.
  // (K3_DewasaLansia.md §Section 3 — Aturan indikator rujuk)
  const isWajibRujukSection3 = evaluasiIndikatorSection3DewasaLansia({
    tekanan_darah: tekananDarah,
    gula_darah: gulaDarah,
  });

  /**
   * Handler perubahan Berat Badan.
   * - Menghitung ulang IMT dan memilih opsi Choice Chips otomatis.
   * - Jika BB dikosongkan (backspace), seketika membersihkan (clear) hitungan IMT
   *   dan mematikan / deselect pilihan pada Choice Chips IMT (kondisi tidak ada yang terpilih).
   * - Manual override direset saat nilai source field diperbarui.
   * (K3_DewasaLansia.md §Section 2 poin 3)
   */
  function handleBeratBadanChange(val: string) {
    setBeratBadan(val);
    const imt = hitungImtK3(val, tinggiBadan);
    setImtOtomatis(imt);
    if (imt !== null) {
      setImtKlasifikasi(klasifikasiImtK3(imt));
      setImtIsOverridden(false);
    } else {
      // Input kosong atau tidak memenuhi batas anatomis -> clear IMT & deselect chips
      setImtKlasifikasi(null);
      setImtIsOverridden(false);
    }
  }

  /**
   * Handler perubahan Tinggi Badan.
   * - Menghitung ulang IMT dan memilih opsi Choice Chips otomatis.
   * - Jika TB dikosongkan (backspace), seketika membersihkan (clear) hitungan IMT
   *   dan mematikan / deselect pilihan pada Choice Chips IMT (kondisi tidak ada yang terpilih).
   * - Manual override direset saat nilai source field diperbarui.
   * (K3_DewasaLansia.md §Section 2 poin 3)
   */
  function handleTinggiBadanChange(val: string) {
    setTinggiBadan(val);
    const imt = hitungImtK3(beratBadan, val);
    setImtOtomatis(imt);
    if (imt !== null) {
      setImtKlasifikasi(klasifikasiImtK3(imt));
      setImtIsOverridden(false);
    } else {
      // Input kosong atau tidak memenuhi batas anatomis -> clear IMT & deselect chips
      setImtKlasifikasi(null);
      setImtIsOverridden(false);
    }
  }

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
      setTekananDarah(klasifikasiTekananDarahK3(val, diastole));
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
      setTekananDarah(klasifikasiTekananDarahK3(sistole, val));
    }
  }

  function toggleRiwayatKeluarga(option: RiwayatKeluargaPenyakitK3Option) {
    if (isLocked) return;
    setRiwayatKeluarga((current) =>
      current.includes(option)
        ? current.filter((v) => v !== option)
        : [...current, option],
    );
  }

  function toggleRiwayatDiri(option: RiwayatDiriSendiriK3Option) {
    if (isLocked) return;
    setRiwayatDiri((current) =>
      current.includes(option)
        ? current.filter((v) => v !== option)
        : [...current, option],
    );
  }

  function handleTogglePerilakuBerisiko(
    key: PerilakuBerisikoKey,
    value: YaTidakChoice,
  ) {
    if (isLocked) return;
    setPerilakuBerisikoState((prev) => ({
      ...prev,
      [key]: prev[key] === value ? null : value,
    }));
  }

  // Nilai yang ditampilkan dalam mode locked berasal dari data tersimpan terkini
  const displayedRiwayatKeluarga: string[] = isLocked
    ? (savedRiwayatKeluarga ?? [])
    : riwayatKeluarga;
  const displayedRiwayatDiri: string[] = isLocked
    ? (savedRiwayatDiri ?? [])
    : riwayatDiri;
  const displayedPerilakuBerisiko: string[] = useMemo(() => {
    if (isLocked) {
      return savedPerilakuBerisiko ?? [];
    }
    return serializePerilakuBerisiko(perilakuBerisikoState);
  }, [isLocked, savedPerilakuBerisiko, perilakuBerisikoState]);

  const activePerilakuBerisiko = useMemo(() => {
    if (isLocked) {
      return parseInitialPerilakuBerisiko(savedPerilakuBerisiko);
    }
    return perilakuBerisikoState;
  }, [isLocked, savedPerilakuBerisiko, perilakuBerisikoState]);

  // ─── Sinkronisasi Payload ke Parent (queue-screening-gate) ─────────────────
  // Dipanggil setiap kali ada perubahan state form.
  // Snapshot usia selalu diambil dari props.usia (frontend display value);
  // backend akan kalkulasi ulang dari tanggal_lahir DB (§7.2).
  useEffect(() => {
    if (!onPayloadChange) return;

    const kesimpulanRujukan =
      isWajibRujukSection3 || isWajibRujukSection5 || isWajibRujukSection6;
    const indikatorTbcPositif = isWajibRujukSection6;

    const answers: Record<string, unknown> = {
      usia: props.usia,
      no_hp: noHpDraft || null,
      // Identitas 1x (riwayat & perilaku)
      riwayat_keluarga_penyakit: displayedRiwayatKeluarga,
      riwayat_diri_sendiri: displayedRiwayatDiri,
      perilaku_berisiko_diri_sendiri: displayedPerilakuBerisiko,
      // Section 1
      waktu_ke_posyandu: waktuKePosyandu,
      // Section 2
      berat_badan: beratBadan !== "" ? parseFloat(beratBadan) : null,
      tinggi_badan: tinggiBadan !== "" ? parseFloat(tinggiBadan) : null,
      imt: imtOtomatis,
      imt_klasifikasi: imtKlasifikasi,
      imt_is_overridden: imtIsOverridden,
      // Section 3
      lingkar_perut: lingkarPerut !== "" ? parseFloat(lingkarPerut) : null,
      sistole: sistole !== "" ? parseInt(sistole, 10) : null,
      diastole: diastole !== "" ? parseInt(diastole, 10) : null,
      tekanan_darah: tekananDarah,
      kadar_gula_darah: kadarGulaDarah !== "" ? parseFloat(kadarGulaDarah) : null,
      gula_darah: gulaDarah,
      // Section 4
      tes_hitungan_jari_mata_kanan: tesHitunganJariMataKanan,
      tes_hitungan_jari_mata_kiri: tesHitunganJariMataKiri,
      tes_berbisik_telinga_kanan: tesBerbisikTelingaKanan,
      tes_berbisik_telinga_kiri: tesBerbisikTelingaKiri,
      // Section 5: PUMA (selalu aktif untuk semua usia)
      puma_jenis_kelamin: pumaJenisKelamin,
      puma_usia: pumaUsia,
      puma_merokok: pumaMerokok,
      puma_napas_pendek: pumaNapasPendek,
      puma_dahak: pumaDahak,
      puma_batuk: pumaBatuk,
      puma_spirometri: pumaSpirometri,
      skor_puma: skorPuma,
      kategori_puma: kategoriPuma,
      // Section 6: TBC
      batuk_terus_menerus: batukTerusMenerus,
      demam_lebih_2_minggu: demamLebih2Minggu,
      bb_tidak_naik_atau_turun_2_bulan: bbTidakNaikTurun2Bulan,
      kontak_erat_pasien_tbc: kontakEratPasienTbc,
      // Section 7: Kontrasepsi (selalu aktif untuk semua usia)
      alat_kontrasepsi: usiaDewasaAlatKontrasepsi,
      // Section 8: Edukasi & Rujuk
      edukasi,
      keterangan_edukasi: keteranganEdukasi,
      rujuk,
      keterangan_rujuk: keteranganRujuk,
    };

    const errors: string[] = [];
    const hasSistoleOrDiastole = sistole.trim() !== "" || diastole.trim() !== "";
    if (hasSistoleOrDiastole && !tekananDarah) {
      errors.push("Klasifikasi Tekanan Darah wajib dipilih jika Sistole/Diastole diisi.");
    }
    if (noHpError) errors.push(noHpError);
    if (!waktuKePosyandu) {
      errors.push("Waktu ke Posyandu wajib diisi.");
    } else {
      const todayEnd = new Date();
      todayEnd.setHours(23, 59, 59, 999);
      if (new Date(waktuKePosyandu) > todayEnd) {
        errors.push("Tanggal maksimum yang diperbolehkan adalah tanggal hari ini.");
      }
    }
    if (beratBadan === "") {
      errors.push("Berat Badan wajib diisi.");
    } else if (parseFloat(beratBadan) <= 1) {
      errors.push("Berat Badan harus lebih dari 1 kg (batas rasionalitas anatomis).");
    }
    if (tinggiBadan === "") {
      errors.push("Tinggi Badan wajib diisi.");
    } else if (parseFloat(tinggiBadan) <= 20) {
      errors.push("Tinggi Badan harus lebih dari 20 cm (batas rasionalitas anatomis).");
    }
    if (edukasi === "Ya" && !keteranganEdukasi.trim()) {
      errors.push("Tulis edukasi yang diberikan wajib diisi.");
    }
    if (edukasi === "Tidak" && !keteranganEdukasi.trim()) {
      errors.push("Alasan mengapa tidak diberikan edukasi wajib diisi.");
    }
    if (rujuk === "Ya" && !keteranganRujuk.trim()) {
      errors.push("Tulis rujukan yang diberikan wajib diisi.");
    }

    onPayloadChange({
      answers,
      kesimpulanRujukan,
      indikatorTbcPositif,
      isValid: errors.length === 0,
      errors,
    });
  }, [
    onPayloadChange,
    props.usia,
    noHpDraft,
    noHpError,
    displayedRiwayatKeluarga,
    displayedRiwayatDiri,
    displayedPerilakuBerisiko,
    waktuKePosyandu,
    beratBadan,
    tinggiBadan,
    imtOtomatis,
    imtKlasifikasi,
    imtIsOverridden,
    lingkarPerut,
    sistole,
    diastole,
    tekananDarah,
    kadarGulaDarah,
    gulaDarah,
    tesHitunganJariMataKanan,
    tesHitunganJariMataKiri,
    tesBerbisikTelingaKanan,
    tesBerbisikTelingaKiri,
    pumaJenisKelamin,
    pumaUsia,
    pumaMerokok,
    pumaNapasPendek,
    pumaDahak,
    pumaBatuk,
    pumaSpirometri,
    skorPuma,
    kategoriPuma,
    batukTerusMenerus,
    demamLebih2Minggu,
    bbTidakNaikTurun2Bulan,
    kontakEratPasienTbc,
    usiaDewasaAlatKontrasepsi,
    edukasi,
    keteranganEdukasi,
    rujuk,
    keteranganRujuk,
    isWajibRujukSection3,
    isWajibRujukSection5,
    isWajibRujukSection6,
  ]);

  return (
    <div className="space-y-6">
      <FormSection title="Identitas">
        <FormField>
          <div className="grid gap-3 md:grid-cols-2">
            <AutoFillLockedField
              id="identitas-dl-nama"
              label="Nama"
              value={nama || "-"}
            />
            <AutoFillLockedField
              id="identitas-dl-jenis-kelamin"
              label="Jenis Kelamin"
              value={formatJenisKelamin(jenisKelamin)}
            />
            <AutoFillLockedField
              id="identitas-dl-nik"
              label="NIK"
              value={nik || "-"}
            />
            <AutoFillLockedField
              id="identitas-dl-tanggal-lahir"
              label="Tanggal Lahir"
              value={formatTanggalDisplay(tanggalLahir)}
            />
            <AutoFillLockedField
              id="identitas-dl-usia"
              label="Usia"
              value={typeof usia === "number" ? `${usia} tahun` : "-"}
            />
            <AutoFillLockedField
              id="identitas-dl-status-pernikahan"
              label="Status Pernikahan"
              value={formatStatusPernikahan(statusPernikahan)}
            />
            <AutoFillLockedField
              id="identitas-dl-rt-rw"
              label="RT/RW"
              value={rtRw || "-"}
            />

            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
              No. HP
              <Input
                id="identitas-dl-no-hp"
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
          </div>
        </FormField>

        {/*
         * 1. Riwayat Keluarga (Penyakit)
         * Choice Chips horizontal (multi-select)
         * Opsi: Hipertensi; DM (Diabetes Melitus); Stroke; Jantung; Asma; Kanker; Kolesterol Tinggi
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
              {RIWAYAT_KELUARGA_PENYAKIT_K3_OPTIONS.map((option) => (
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

        {/*
         * 2. Riwayat Diri Sendiri
         * Choice Chips horizontal (multi-select)
         * Opsi: Hipertensi; DM (Diabetes Melitus); Stroke; Jantung; Asma; Kanker; Kolesterol Tinggi
         */}
        <FormField>
          <div className="grid gap-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium text-foreground">
                Riwayat Diri Sendiri
              </span>
              {isLocked && <LockIcon />}
            </div>
            {!isLocked && (
              <p className="text-[10px] text-muted-foreground">Pilih jika ada:</p>
            )}
            <ChoiceChipGroup label="Riwayat Diri Sendiri">
              {RIWAYAT_DIRI_SENDIRI_K3_OPTIONS.map((option) => (
                <LockedChoiceTooltip key={option} isLocked={isLocked}>
                  <ChoiceChip
                    selected={displayedRiwayatDiri.includes(option)}
                    disabled={isLocked}
                    onToggle={() => toggleRiwayatDiri(option)}
                  >
                    {option}
                  </ChoiceChip>
                </LockedChoiceTooltip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/*
         * 3. Perilaku Berisiko Diri Sendiri
         * Setiap item sebagai pertanyaan tersendiri dengan sepasang choice chips [Ya] atau [Tidak].
         */}
        <FormField>
          <div className="grid gap-4">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium text-foreground">
                Perilaku Berisiko Diri Sendiri
              </span>
              {isLocked && <LockIcon />}
            </div>

            <div className="grid gap-3">
              {PERILAKU_BERISIKO_ITEMS.map((item) => {
                const currentValue = activePerilakuBerisiko[item.key];
                return (
                  <div key={item.key} className="grid gap-1.5">
                    <span className="text-sm font-medium text-foreground">
                      {item.label}
                    </span>
                    <ChoiceChipGroup label={item.label}>
                      <LockedChoiceTooltip isLocked={isLocked}>
                        <ChoiceChip
                          selected={currentValue === "YA"}
                          disabled={isLocked}
                          onToggle={() => handleTogglePerilakuBerisiko(item.key, "YA")}
                        >
                          Ya
                        </ChoiceChip>
                      </LockedChoiceTooltip>
                      <LockedChoiceTooltip isLocked={isLocked}>
                        <ChoiceChip
                          selected={currentValue === "TIDAK"}
                          disabled={isLocked}
                          onToggle={() => handleTogglePerilakuBerisiko(item.key, "TIDAK")}
                        >
                          Tidak
                        </ChoiceChip>
                      </LockedChoiceTooltip>
                    </ChoiceChipGroup>
                  </div>
                );
              })}
            </div>

            {queueId && category ? (
              <RiwayatDataAwalControls
                idPrefix="dl-riwayat-perilaku"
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
       * (K3_DewasaLansia.md §Section 1)
       * ================================================================ */}
      <FormSection title="Section 1">
        <FormField>
          {/*
           * 1. Waktu ke Posyandu
           * - Komponen: Date picker.
           * - Format: tanggal/bulan/tahun (browser native date input, `type="date"`).
           * - Default: hari ini (today).
           * - Pengisian tanggal masa depan dilarang; nilai maksimum: tanggal hari ini.
           * - Representasi UI dari riwayat_pendaftaran.waktu_daftar.
           * (K3_DewasaLansia.md §Section 1 poin 1)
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
       * Section 2 — Antropometri: Berat Badan, Tinggi Badan, IMT
       * (K3_DewasaLansia.md §Section 2)
       * ================================================================ */}
      <FormSection title="Section 2">
        {/*
         * 1. Berat Badan
         * - Komponen: Number Input.
         * - Suffix: “kg”.
         * - Batas minimum rasionalitas anatomis: Berat Badan > 1 kg.
         * (K3_DewasaLansia.md §Section 2 poin 1)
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
         * - Komponen: Number Input.
         * - Suffix: “cm”.
         * - Batas minimum rasionalitas anatomis: Tinggi Badan > 20 cm.
         * (K3_DewasaLansia.md §Section 2 poin 2)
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
         * - Rumus: BB / (TB/100)^2
         * - Dihitung otomatis setelah BB > 0 dan TB > 0.
         * - Dibulatkan hingga maksimal 1 atau 2 angka di belakang koma.
         * - Menyeleksi Choice Chips horizontal (single-select) secara otomatis:
         *   SK, K, N, G, O.
         * - Manual override melalui Pop-Up Dialog “LAKUKAN PERUBAHAN OPSI?”.
         * - Perubahan manual tidak mereset/memengaruhi Berat Badan dan Tinggi Badan.
         * - Backspace / pengosongan input seketika membersihkan IMT dan mematikan (deselect) Choice Chips.
         * (K3_DewasaLansia.md §Section 2 poin 3)
         */}
        <FormField>
          <div className="grid gap-3">
            {/* Display nilai IMT otomatis (read-only) */}
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                3. IMT (Indeks Massa Tubuh)
              </span>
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
                <span className="shrink-0 text-sm text-muted-foreground">
                  kg/m²
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Dihitung otomatis dari Berat Badan dan Tinggi Badan.
              </p>
            </div>

            {/*
             * Choice Chips IMT — single-select, auto-select, manual override
             * via AutoFillField (Pop-Up Dialog "LAKUKAN PERUBAHAN OPSI?").
             * Field otomatis berada dalam kondisi locked/read-only;
             * perubahan manual dilakukan melalui dialog konfirmasi.
             * (K3_DewasaLansia.md §Section 2 poin 3)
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
                  {IMT_KLASIFIKASI_K3_OPTIONS.map((chip) => (
                    <ChoiceChip
                      key={chip}
                      selected={imtKlasifikasi === chip}
                      onToggle={() => {
                        // Hanya boleh diubah jika field editable (sudah melewati
                        // konfirmasi dialog manual override "LAKUKAN PERUBAHAN OPSI?").
                        if (isEditable) {
                          setImtKlasifikasi((prev) => (prev === chip ? null : chip));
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
       * Section 3 — Pemeriksaan Fisik & Laboratorium Sederhana
       * (K3_DewasaLansia.md §Section 3)
       * ================================================================ */}
      <FormSection title="Section 3">
        {/*
         * Helper text & Titik Indikator Otomatis
         * "Jika hasil pemeriksan Tekanan Darah/Gula Darah tergolong tinggi,
         * maka sasaran wajib rujuk."
         * Merah: "Wajib Rujuk!" jika kriteria terpenuhi.
         * Hijau Daun Segar: "Tidak Wajib Rujuk" jika kriteria tidak terpenuhi.
         * (K3_DewasaLansia.md §Section 3 — Aturan indikator rujuk)
         */}
        <FormField>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3">
            <HelperText>
              Jika hasil pemeriksan Tekanan Darah/Gula Darah tergolong tinggi, maka sasaran wajib rujuk.
            </HelperText>
            <div data-referral-indicator="section-3" className="flex items-center gap-2 shrink-0">
              <div
                className={cn(
                  "size-3 shrink-0 rounded-full",
                  isWajibRujukSection3 ? "bg-red-500" : "bg-green-500",
                )}
              />
              <span className="text-xs font-bold text-foreground">
                {isWajibRujukSection3 ? "Wajib Rujuk!" : "Tidak Wajib Rujuk"}
              </span>
            </div>
          </div>
        </FormField>

        {/*
         * 1. Lingkar Perut
         * - Komponen: Number Input.
         * - Suffix: "cm".
         * (K3_DewasaLansia.md §Section 3 poin 1)
         */}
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
                placeholder="Contoh: 80"
              />
              <span className="shrink-0 text-sm text-muted-foreground">cm</span>
            </div>
          </label>
        </FormField>

        {/*
         * 2. Sistole/Diastole & 3. Tekanan Darah
         * - Terdiri dari dua kolom Number Input yang terpisah.
         * - Kedua kolom disejajarkan secara visual.
         * - Di antara kedua kolom terdapat elemen garis miring ("/").
         * - Suffix: "mmHg".
         * - Tekanan Darah diklasifikasi secara manual menggunakan Choice Chips horizontal
         *   (single-select) oleh kader.
         * - Wajib dipilih jika Sistole/Diastole diisi.
         * (K3_DewasaLansia.md §Section 3 poin 2–3)
         */}
        <FormField>
          <div className="grid gap-3">
            <span className="text-sm font-medium text-foreground">
              2. Sistole/Diastole
            </span>
            <div className="flex items-center gap-2">
              <Input
                id="s3-sistole"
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
                id="s3-diastole"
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
              Rendah (R): &lt;100 / &lt;60 | Normal (N): 100–139 / 60–89 | Tinggi (T): ≥140 / ≥90
            </HelperText>

            <div className="grid gap-1.5 mt-1">
              <span className="text-sm font-medium text-foreground">
                3. Tekanan Darah
              </span>
              <p className="text-xs text-muted-foreground">
                Terpilih otomatis berdasarkan sistole/diastole. Dapat diubah atau dibatalkan secara fleksibel.
              </p>
              <ChoiceChipGroup label="Tekanan Darah">
                {TEKANAN_DARAH_KLASIFIKASI_K3_OPTIONS.map((chip) => (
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

        {/*
         * 4. Kadar Gula Darah
         * - Komponen: Number Input.
         * - Suffix: "mg/dL".
         */}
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

        {/*
         * 5. Gula Darah
         * - Komponen: Choice Chips horizontal (single-select).
         * - Opsi: Rendah (R) | Normal (N) | Tinggi (T).
         * (K3_DewasaLansia.md §Section 3 poin 4)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              5. Gula Darah
            </span>
            <ChoiceChipGroup label="Gula Darah">
              {GULA_DARAH_K3_OPTIONS.map((chip) => (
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
       * Section 4 — Pemeriksaan Indera
       * (K3_DewasaLansia.md §Section 4)
       * ================================================================ */}
      <FormSection title="Section 4">
        {/*
         * 1. Tes Hitungan Jari Tangan (Mata Kanan)
         * - Komponen: Choice Chips horizontal (single-select).
         * - Opsi: Normal | Gangguan.
         * (K3_DewasaLansia.md §Section 4 poin 1)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Tes Hitungan Jari Tangan (Mata Kanan)
            </span>
            <ChoiceChipGroup label="Tes Hitungan Jari Tangan (Mata Kanan)">
              {TES_FUNGSI_INDERA_K3_OPTIONS.map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={tesHitunganJariMataKanan === chip}
                  onToggle={() =>
                    setTesHitunganJariMataKanan((prev) =>
                      prev === chip ? null : chip,
                    )
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/*
         * 2. Tes Hitungan Jari Tangan (Mata Kiri)
         * - Komponen: Choice Chips horizontal (single-select).
         * - Opsi: Normal | Gangguan.
         * (K3_DewasaLansia.md §Section 4 poin 2)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Tes Hitungan Jari Tangan (Mata Kiri)
            </span>
            <ChoiceChipGroup label="Tes Hitungan Jari Tangan (Mata Kiri)">
              {TES_FUNGSI_INDERA_K3_OPTIONS.map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={tesHitunganJariMataKiri === chip}
                  onToggle={() =>
                    setTesHitunganJariMataKiri((prev) =>
                      prev === chip ? null : chip,
                    )
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/*
         * 3. Tes Berbisik (Telinga Kanan)
         * - Komponen: Choice Chips horizontal (single-select).
         * - Opsi: Normal | Gangguan.
         * (K3_DewasaLansia.md §Section 4 poin 3)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              3. Tes Berbisik (Telinga Kanan)
            </span>
            <ChoiceChipGroup label="Tes Berbisik (Telinga Kanan)">
              {TES_FUNGSI_INDERA_K3_OPTIONS.map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={tesBerbisikTelingaKanan === chip}
                  onToggle={() =>
                    setTesBerbisikTelingaKanan((prev) =>
                      prev === chip ? null : chip,
                    )
                  }
                >
                  {chip}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/*
         * 4. Tes Berbisik (Telinga Kiri)
         * - Komponen: Choice Chips horizontal (single-select).
         * - Opsi: Normal | Gangguan.
         * (K3_DewasaLansia.md §Section 4 poin 4)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              4. Tes Berbisik (Telinga Kiri)
            </span>
            <ChoiceChipGroup label="Tes Berbisik (Telinga Kiri)">
              {TES_FUNGSI_INDERA_K3_OPTIONS.map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={tesBerbisikTelingaKiri === chip}
                  onToggle={() =>
                    setTesBerbisikTelingaKiri((prev) =>
                      prev === chip ? null : chip,
                    )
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
       * Section 5 — Kuesioner PUMA/PPOK
       * (K3_DewasaLansia.md §Section 5)
       * ================================================================ */}
      <FormSection title="Section 5">
        {/*
         * Helper text & Titik Indikator Otomatis
         * "Kuesioner PUMA/PPOK hanya diisi usia 40 tahun keatas, Jika sasaran menjawab dengan score >6, maka sasaran wajib dirujuk."
         * Merah: "Wajib Rujuk!" jika kriteria terpenuhi (skor > 6).
         * Hijau Daun Segar: "Tidak Wajib Rujuk" jika kriteria tidak terpenuhi.
         * (K3_DewasaLansia.md §Section 5 — Aturan Section 5)
         */}
        <FormField>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3">
            <HelperText>
              Kuesioner PUMA/PPOK. Jika sasaran menjawab dengan score &gt;6, maka sasaran wajib dirujuk.
            </HelperText>
            <div data-referral-indicator="section-5" className="flex items-center gap-2 shrink-0">
              <div
                className={cn(
                  "size-3 shrink-0 rounded-full",
                  isWajibRujukSection5 ? "bg-red-500" : "bg-green-500",
                )}
              />
              <span className="text-xs font-bold text-foreground">
                {isWajibRujukSection5 ? "Wajib Rujuk!" : "Tidak Wajib Rujuk"}
              </span>
            </div>
          </div>
        </FormField>

        <>
          {/*
             * 1. Jenis Kelamin
             * - Komponen: Choice Chips horizontal (single-select).
             * - Opsi: Perempuan = 0 | Laki-Laki = 1.
             * - Dapat diubah secara manual oleh pengguna.
             * (K3_DewasaLansia.md §Section 5 poin 1)
             */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                1. Jenis Kelamin
              </span>
              <ChoiceChipGroup label="Jenis Kelamin">
                {PUMA_JENIS_KELAMIN_OPTIONS.map((chip) => (
                  <ChoiceChip
                    key={chip}
                    selected={pumaJenisKelamin === chip}
                    onToggle={() =>
                      setPumaJenisKelamin((prev) => (prev === chip ? null : chip))
                    }
                  >
                    {chip}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/*
             * 2. Usia
             * - Komponen: Choice Chips horizontal (single-select).
             * - Opsi: 40-49 = 0 | 50-59 = 1 | >= 60 = 2.
             * - Dapat diubah secara manual oleh pengguna.
             * (K3_DewasaLansia.md §Section 5 poin 2)
             */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                2. Usia
              </span>
              <ChoiceChipGroup label="Usia">
                {PUMA_USIA_OPTIONS.map((chip) => (
                  <ChoiceChip
                    key={chip}
                    selected={pumaUsia === chip}
                    onToggle={() =>
                      setPumaUsia((prev) => (prev === chip ? null : chip))
                    }
                  >
                    {chip}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/*
             * 3. Merokok
             * - Komponen: Choice Chips vertikal (single-select).
             * - Opsi: Tidak = 0 | < 20 Bungkus pertahun = 0 | 20-30 Bungkus pertahun = 1 | > 30 Bungkus pertahun = 2.
             * - Single-select dengan toggle/deselect klik-ulang.
             * (K3_DewasaLansia.md §Section 5 poin 3)
             */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                3. Merokok
              </span>
              <ChoiceChipGroup
                label="Merokok"
                className="flex flex-col items-start gap-2"
              >
                {PUMA_MEROKOK_OPTIONS.map((chip) => (
                  <ChoiceChip
                    key={chip}
                    selected={pumaMerokok === chip}
                    onToggle={() =>
                      setPumaMerokok((prev) => (prev === chip ? null : chip))
                    }
                  >
                    {chip}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/*
             * 4. Apakah Anda Pernah merasa napas pendek ketika berjalan lebih cepat pada jalan yang datar atau pada jalan yang sedikit menanjak?
             * - Komponen: Choice Chips horizontal (single-select): Tidak = 0 | Ya = 1.
             * (K3_DewasaLansia.md §Section 5 poin 4)
             */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                4. Apakah Anda Pernah merasa napas pendek ketika berjalan lebih cepat pada jalan yang datar atau pada jalan yang sedikit menanjak?
              </span>
              <ChoiceChipGroup label="Napas Pendek">
                {PUMA_YA_TIDAK_OPTIONS.map((chip) => (
                  <ChoiceChip
                    key={chip}
                    selected={pumaNapasPendek === chip}
                    onToggle={() =>
                      setPumaNapasPendek((prev) =>
                        prev === chip ? null : chip,
                      )
                    }
                  >
                    {chip}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/*
             * 5. Apakah anda mempunyai dahak yang berasal dari paru atau kesulitan mengeluarkan dahak saat Anda sedang tidak menderita flu?
             * - Komponen: Choice Chips horizontal (single-select): Tidak = 0 | Ya = 1.
             * (K3_DewasaLansia.md §Section 5 poin 5)
             */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                5. Apakah anda mempunyai dahak yang berasal dari paru atau kesulitan mengeluarkan dahak saat Anda sedang tidak menderita flu?
              </span>
              <ChoiceChipGroup label="Dahak">
                {PUMA_YA_TIDAK_OPTIONS.map((chip) => (
                  <ChoiceChip
                    key={chip}
                    selected={pumaDahak === chip}
                    onToggle={() =>
                      setPumaDahak((prev) =>
                        prev === chip ? null : chip,
                      )
                    }
                  >
                    {chip}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/*
             * 6. Apakah anda Biasanya batuk saat Anda sedang tidak menderita flu?
             * - Komponen: Choice Chips horizontal (single-select): Tidak = 0 | Ya = 1.
             * (K3_DewasaLansia.md §Section 5 poin 6)
             */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                6. Apakah anda Biasanya batuk saat Anda sedang tidak menderita flu?
              </span>
              <ChoiceChipGroup label="Batuk Tanpa Flu">
                {PUMA_YA_TIDAK_OPTIONS.map((chip) => (
                  <ChoiceChip
                    key={chip}
                    selected={pumaBatuk === chip}
                    onToggle={() =>
                      setPumaBatuk((prev) =>
                        prev === chip ? null : chip,
                      )
                    }
                  >
                    {chip}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/*
             * 7. Apakah Dokter atau tenaga kesehatan lainnya pernah meminta Anda untuk melakukan pemeriksaan spirometri atau peakflow meter (meniup ke dalam suatu alat)?
             * - Komponen: Choice Chips horizontal (single-select): Tidak = 0 | Ya = 1.
             * (K3_DewasaLansia.md §Section 5 poin 7)
             */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                7. Apakah Dokter atau tenaga kesehatan lainnya pernah meminta Anda untuk melakukan pemeriksaan spirometri atau peakflow meter (meniup ke dalam suatu alat)?
              </span>
              <ChoiceChipGroup label="Pemeriksaan Spirometri">
                {PUMA_YA_TIDAK_OPTIONS.map((chip) => (
                  <ChoiceChip
                    key={chip}
                    selected={pumaSpirometri === chip}
                    onToggle={() =>
                      setPumaSpirometri((prev) =>
                        prev === chip ? null : chip,
                      )
                    }
                  >
                    {chip}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/*
             * 8. Skor PUMA/PPOK
             * - Sistem otomatis mengalkulasi dan menampilkan hasil skor (contoh: <=6 atau >6).
             * (K3_DewasaLansia.md §Section 5 poin 8)
             */}
          <FormField>
            <div className="grid gap-2 rounded-md border p-3 bg-card">
              <span className="text-sm font-semibold text-foreground">
                8. Skor PUMA/PPOK
              </span>
              {skorPuma !== null ? (
                <div className="flex items-center gap-3">
                  <span className="text-2xl font-bold text-foreground">
                    {skorPuma}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
                      skorPuma > 6
                        ? "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400"
                        : "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
                    )}
                  >
                    {kategoriPuma} ({skorPuma > 6 ? "Wajib Rujuk" : "Tidak Wajib Rujuk"})
                  </span>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground italic">
                  {isMerokokTidak
                    ? "Skor terhitung otomatis."
                    : pumaMerokok
                      ? "Menunggu seluruh pertanyaan kuesioner terisi lengkap."
                      : "Pilih status Merokok untuk memicu kalkulasi Skor PUMA."}
                </p>
              )}
            </div>
          </FormField>
        </>
      </FormSection>

      {/* ================================================================
       * Section 6 — Skrining Gejala TBC
       * (K3_DewasaLansia.md §Section 6)
       * ================================================================ */}
      <FormSection title="Section 6">
        {/*
         * Helper text & Titik Indikator Otomatis
         * "Jika 2 gejala terpenuhi, maka sasaran wajib rujuk"
         * Merah: "Wajib Rujuk!" jika kriteria terpenuhi (>= 2 Ya).
         * Hijau Daun Segar: "Tidak Wajib Rujuk" jika kriteria tidak terpenuhi.
         * (K3_DewasaLansia.md §Section 6 — Aturan indikator rujuk)
         */}
        <FormField>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3">
            <HelperText>
              Jika 2 gejala terpenuhi, maka sasaran wajib rujuk.
            </HelperText>
            <div data-referral-indicator="section-6" className="flex items-center gap-2 shrink-0">
              <div
                className={cn(
                  "size-3 shrink-0 rounded-full",
                  isWajibRujukSection6 ? "bg-red-500" : "bg-green-500",
                )}
              />
              <span className="text-xs font-bold text-foreground">
                {isWajibRujukSection6 ? "Wajib Rujuk!" : "Tidak Wajib Rujuk"}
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
              {GEJALA_TBC_K3_OPTIONS.map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={batukTerusMenerus === chip}
                  onToggle={() =>
                    setBatukTerusMenerus((prev) =>
                      prev === chip ? null : chip,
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
              {GEJALA_TBC_K3_OPTIONS.map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={demamLebih2Minggu === chip}
                  onToggle={() =>
                    setDemamLebih2Minggu((prev) =>
                      prev === chip ? null : chip,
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
              {GEJALA_TBC_K3_OPTIONS.map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={bbTidakNaikTurun2Bulan === chip}
                  onToggle={() =>
                    setBbTidakNaikTurun2Bulan((prev) =>
                      prev === chip ? null : chip,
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
              {GEJALA_TBC_K3_OPTIONS.map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={kontakEratPasienTbc === chip}
                  onToggle={() =>
                    setKontakEratPasienTbc((prev) =>
                      prev === chip ? null : chip,
                    )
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
       * Section 7 — Kontrasepsi / KB
       * (K3_DewasaLansia.md §Section 7)
       * ================================================================ */}
      <FormSection title="Section 7">
        {/*
         * 1. Usia Dewasa yang menggunakan Alat Kontrasepsi (Pil / Kondom / Lainnya)
         * - Komponen: Choice Chips horizontal (single-select): Ya | Tidak.
         * - Aktif untuk semua usia (18 tahun ke atas).
         * (K3_DewasaLansia.md §Section 7)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Usia Dewasa yang menggunakan Alat Kontrasepsi (Pil / Kondom / Lainnya)
            </span>
            <ChoiceChipGroup label="Penggunaan Alat Kontrasepsi">
              {KONTRASEPSI_K3_OPTIONS.map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={usiaDewasaAlatKontrasepsi === chip}
                  onToggle={() =>
                    setUsiaDewasaAlatKontrasepsi((prev) =>
                      prev === chip ? null : chip,
                    )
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
       * Section 8 — Edukasi dan Rujuk
       * (K3_DewasaLansia.md §Section 8)
       * ================================================================ */}
      <FormSection title="Section 8">
        {/*
         * 1. Edukasi
         * - Choice Chips horizontal (single-select): Ya | Tidak.
         * - Jika "Ya": textarea dengan helper text "Tulis edukasi yang diberikan".
         * - Jika "Tidak": textarea dengan helper text "Tulis alasan mengapa tidak diberikan edukasi".
         * (K3_DewasaLansia.md §Section 8 poin 1)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Edukasi
            </span>
            <ChoiceChipGroup label="Edukasi">
              {EDUKASI_RUJUK_K3_OPTIONS.map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={edukasi === chip}
                  onToggle={() => {
                    setEdukasi((prev) => (prev === chip ? null : chip));
                    setKeteranganEdukasi("");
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
                id="k3-s8-edukasi-ya"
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
                id="k3-s8-edukasi-tidak"
                value={keteranganEdukasi}
                onChange={(e) => setKeteranganEdukasi(e.target.value)}
                placeholder="Tulis alasan mengapa tidak diberikan edukasi..."
                rows={3}
              />
              <HelperText>Tulis alasan mengapa tidak diberikan edukasi</HelperText>
            </label>
          </FormField>
        )}

        {/*
         * 2. Rujuk
         * - Choice Chips horizontal (single-select): Ya | Tidak.
         * - Jika "Ya": textarea dengan helper text "Tulis rujukan yang diberikan".
         * - Jika "Tidak": textarea dengan helper text "Alasan/Keterangan (opsional)".
         * (K3_DewasaLansia.md §Section 8 poin 2)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Rujuk
            </span>
            <ChoiceChipGroup label="Rujuk">
              {EDUKASI_RUJUK_K3_OPTIONS.map((chip) => (
                <ChoiceChip
                  key={chip}
                  selected={rujuk === chip}
                  onToggle={() => {
                    setRujuk((prev) => (prev === chip ? null : chip));
                    setKeteranganRujuk("");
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
                id="k3-s8-rujuk-ya"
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
                id="k3-s8-rujuk-tidak"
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

