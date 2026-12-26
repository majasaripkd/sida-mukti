"use client";

import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { Lock } from "lucide-react";

import { ChoiceChip, ChoiceChipGroup } from "@/components/ui/choice-chip";
import { Badge } from "@/components/ui/badge";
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
  RIWAYAT_KELUARGA_PENYAKIT_K3_AKS_OPTIONS,
  type RiwayatKeluargaPenyakitK3AksOption,
  RIWAYAT_DIRI_SENDIRI_K3_AKS_OPTIONS,
  type RiwayatDiriSendiriK3AksOption,
  AKS_BAB_OPTIONS,
  type AksBabOption,
  AKS_BAK_OPTIONS,
  type AksBakOption,
  AKS_MEMBERSIHKAN_DIRI_OPTIONS,
  type AksMembersihkanDiriOption,
  AKS_PENGGUNAAN_WC_OPTIONS,
  type AksPenggunaanWcOption,
  AKS_MAKAN_MINUM_OPTIONS,
  type AksMakanMinumOption,
  AKS_BERGERAK_OPTIONS,
  type AksBergerakOption,
  AKS_BERJALAN_OPTIONS,
  type AksBerjalanOption,
  AKS_BERPAKAIAN_OPTIONS,
  type AksBerpakaianOption,
  AKS_NAIK_TURUN_TANGGA_OPTIONS,
  type AksNaikTurunTanggaOption,
  AKS_MANDI_OPTIONS,
  type AksMandiOption,
  TINGKAT_KETERGANTUNGAN_AKS_OPTIONS,
  EDUKASI_RUJUK_AKS_OPTIONS,
  type EdukasiRujukAksOption,
  hitungTotalSkorAks,
  hitungTingkatKetergantunganAks,
  evaluasiIndikatorSection2Aks,
} from "@/lib/validations/k3-aks";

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

export interface FormAksProps {
  queueId?: string;
  category?: QueueCategory;
  /**
   * Usia saat ini dari master_warga.
   * Nilai usia wajib dikunci (snapshotted) dan disimpan sebagai data statis
   * (hardcoded value) di dalam field JSONB payload_jawaban pada tabel hasil_skrining.
   * (K3_Aks.md §Identitas – Usia)
   */
  usia: number;

  /**
   * Data identitas tambahan dari master_warga (read-only).
   */
  nama?: string;
  jenisKelamin?: string;
  nik?: string;
  tanggalLahir?: string;
  statusPernikahan?: string | null;
  rtRw?: string;

  /**
   * No. HP dari master_warga.
   * Jika kosong di master_warga, kader dapat mengisinya secara manual saat skrining.
   * (K3_Aks.md §Identitas – No. HP)
   */
  noHp?: string | null;

  /**
   * Data Riwayat Keluarga (Penyakit) dari kunjungan pertama.
   * null = belum pernah diisi (kunjungan pertama); non-null = sudah diisi (terkunci).
   */
  riwayatKeluargaPenyakit?: string[] | null;

  /**
   * Data Riwayat Diri Sendiri dari kunjungan pertama.
   * null = belum pernah diisi (kunjungan pertama); non-null = sudah diisi (terkunci).
   */
  riwayatDiriSendiri?: string[] | null;

  /**
   * Data Perilaku Berisiko Diri Sendiri dari kunjungan pertama.
   * null = belum pernah diisi (kunjungan pertama); non-null = sudah diisi (terkunci).
   */
  perilakuBerisikoDiriSendiri?: string[] | null;

  /** Callback untuk sinkronisasi payload jawaban ke parent screening gate. */
  /** Draf jawaban tersimpan dari Local Storage (jika ada). */
  draftAnswers?: Record<string, unknown> | null;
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
 * Form Skrining K3 - AKS
 * Dokumen Sumber: _Global/K3_Aks.md
 * Scope Fase Ini: FORM SKRINING K3 - AKS › Identitas › Aturan Pengisian Data Riwayat dan Perilaku
 */
export function FormAks({
  queueId,
  category,
  usia,
  nama = "",
  jenisKelamin = "",
  nik = "",
  tanggalLahir = "",
  statusPernikahan = null,
  rtRw = "",
  noHp: initialNoHp = null,
  riwayatKeluargaPenyakit: initialRiwayatKeluarga = null,
  riwayatDiriSendiri: initialRiwayatDiri = null,
  perilakuBerisikoDiriSendiri: initialPerilakuBerisiko = null,
  draftAnswers,
  onPayloadChange,
  onEditStateChange,
  onRiwayatDataAwalSaved,
  onRequirePetugas,
}: Readonly<FormAksProps>) {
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

  // State lokal tersimpan untuk berbagi sumber data K3 terkini dengan Form Dewasa/Lansia
  const [savedRiwayatKeluarga, setSavedRiwayatKeluarga] = useState<string[] | null>(
    initialRiwayatKeluarga,
  );
  const [savedRiwayatDiri, setSavedRiwayatDiri] = useState<string[] | null>(
    initialRiwayatDiri,
  );
  const [savedPerilakuBerisiko, setSavedPerilakuBerisiko] = useState<string[] | null>(
    initialPerilakuBerisiko,
  );

  const [isEditingRiwayat, setIsEditingRiwayat] = useState(false);
  const [isSavingRiwayat, setIsSavingRiwayat] = useState(false);
  const [riwayatFeedback, setRiwayatFeedback] = useState<RiwayatDataAwalFeedback | null>(null);

  useEffect(() => {
    if (!isEditingRiwayat) {
      setSavedRiwayatKeluarga(initialRiwayatKeluarga);
      setSavedRiwayatDiri(initialRiwayatDiri);
      setSavedPerilakuBerisiko(initialPerilakuBerisiko);
    }
  }, [
    isEditingRiwayat,
    initialRiwayatKeluarga,
    initialRiwayatDiri,
    initialPerilakuBerisiko,
  ]);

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

  // State multi-select Choice Chips (kunjungan ke-1 atau saat mode Edit aktif)
  const [riwayatKeluarga, setRiwayatKeluarga] = useState<
    RiwayatKeluargaPenyakitK3AksOption[]
  >(() =>
    isPersistedRiwayat
      ? ((initialRiwayatKeluarga ?? []) as RiwayatKeluargaPenyakitK3AksOption[])
      : ((draftAnswers?.riwayat_keluarga_penyakit as RiwayatKeluargaPenyakitK3AksOption[]) ?? []),
  );
  const [riwayatDiri, setRiwayatDiri] = useState<
    RiwayatDiriSendiriK3AksOption[]
  >(() =>
    isPersistedRiwayat
      ? ((initialRiwayatDiri ?? []) as RiwayatDiriSendiriK3AksOption[])
      : ((draftAnswers?.riwayat_diri_sendiri as RiwayatDiriSendiriK3AksOption[]) ?? []),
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
    return parseInitialPerilakuBerisiko(initialPerilakuBerisiko);
  });

  function handleStartEditRiwayat() {
    setRiwayatKeluarga(
      ((savedRiwayatKeluarga ?? []) as RiwayatKeluargaPenyakitK3AksOption[]).slice(),
    );
    setRiwayatDiri(
      ((savedRiwayatDiri ?? []) as RiwayatDiriSendiriK3AksOption[]).slice(),
    );
    setPerilakuBerisikoState(parseInitialPerilakuBerisiko(savedPerilakuBerisiko));
    setRiwayatFeedback(null);
    setIsEditingRiwayat(true);
    onEditStateChange?.("K3_RIWAYAT_PERILAKU", true);
  }

  function handleCancelEditRiwayat() {
    setRiwayatKeluarga(
      ((savedRiwayatKeluarga ?? []) as RiwayatKeluargaPenyakitK3AksOption[]).slice(),
    );
    setRiwayatDiri(
      ((savedRiwayatDiri ?? []) as RiwayatDiriSendiriK3AksOption[]).slice(),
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

  function toggleRiwayatKeluarga(option: RiwayatKeluargaPenyakitK3AksOption) {
    if (isLocked) return;
    setRiwayatKeluarga((current) =>
      current.includes(option)
        ? current.filter((v) => v !== option)
        : [...current, option],
    );
  }

  function toggleRiwayatDiri(option: RiwayatDiriSendiriK3AksOption) {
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

  // ─── Section 1: Waktu ke Posyandu ─────────────────────────────────────────
  const todayIso = getTodayJakartaDateString();
  const [waktuKePosyandu, setWaktuKePosyandu] = useState<string>(
    () => (typeof draftAnswers?.waktu_ke_posyandu === "string" ? draftAnswers.waktu_ke_posyandu : todayIso)
  );
  const [tanggalError, setTanggalError] = useState<string>("");

  function handleTanggalChange(val: string) {
    setWaktuKePosyandu(val);
    if (!val) {
      setTanggalError("Waktu ke Posyandu wajib diisi.");
      return;
    }
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);
    const inputDate = new Date(val);
    if (inputDate > todayEnd) {
      setTanggalError("Tanggal maksimum yang diperbolehkan adalah tanggal hari ini.");
    } else {
      setTanggalError("");
    }
  }

  // ─── Section 2: Barthel Index ─────────────────────────────────────────────
  const [bab, setBab] = useState<AksBabOption | null>(
    () => (draftAnswers?.bab as AksBabOption) ?? null
  );
  const [bak, setBak] = useState<AksBakOption | null>(
    () => (draftAnswers?.bak as AksBakOption) ?? null
  );
  const [membersihkanDiri, setMembersihkanDiri] =
    useState<AksMembersihkanDiriOption | null>(
      () => (draftAnswers?.membersihkan_diri as AksMembersihkanDiriOption) ?? null
    );
  const [penggunaanWc, setPenggunaanWc] =
    useState<AksPenggunaanWcOption | null>(
      () => (draftAnswers?.penggunaan_wc as AksPenggunaanWcOption) ?? null
    );
  const [makanMinum, setMakanMinum] = useState<AksMakanMinumOption | null>(
    () => (draftAnswers?.makan_minum as AksMakanMinumOption) ?? null
  );
  const [bergerak, setBergerak] = useState<AksBergerakOption | null>(
    () => (draftAnswers?.bergerak as AksBergerakOption) ?? null
  );
  const [berjalan, setBerjalan] = useState<AksBerjalanOption | null>(
    () => (draftAnswers?.berjalan as AksBerjalanOption) ?? null
  );
  const [berpakaian, setBerpakaian] = useState<AksBerpakaianOption | null>(
    () => (draftAnswers?.berpakaian as AksBerpakaianOption) ?? null
  );
  const [naikTurunTangga, setNaikTurunTangga] =
    useState<AksNaikTurunTanggaOption | null>(
      () => (draftAnswers?.naik_turun_tangga as AksNaikTurunTanggaOption) ?? null
    );
  const [mandi, setMandi] = useState<AksMandiOption | null>(
    () => (draftAnswers?.mandi as AksMandiOption) ?? null
  );

  const section2Answers = {
    bab,
    bak,
    membersihkan_diri: membersihkanDiri,
    penggunaan_wc: penggunaanWc,
    makan_minum: makanMinum,
    bergerak,
    berjalan,
    berpakaian,
    naik_turun_tangga: naikTurunTangga,
    mandi,
  };

  const totalSkor = hitungTotalSkorAks(section2Answers);
  const tingkatKetergantungan = hitungTingkatKetergantunganAks(totalSkor);
  const isWajibRujuk = evaluasiIndikatorSection2Aks(section2Answers);

  // ─── Section 3: Edukasi dan Rujuk ─────────────────────────────────────────
  const [edukasi, setEdukasi] = useState<EdukasiRujukAksOption | null>(
    () => (draftAnswers?.edukasi as EdukasiRujukAksOption) ?? null
  );
  const [keteranganEdukasi, setKeteranganEdukasi] = useState<string>(
    () => (typeof draftAnswers?.keterangan_edukasi === "string" ? draftAnswers.keterangan_edukasi : "")
  );

  const [rujuk, setRujuk] = useState<EdukasiRujukAksOption | null>(
    () => (draftAnswers?.rujuk as EdukasiRujukAksOption) ?? null
  );
  const [keteranganRujuk, setKeteranganRujuk] = useState<string>(
    () => (typeof draftAnswers?.keterangan_rujuk === "string" ? draftAnswers.keterangan_rujuk : "")
  );

  // ─── Sinkronisasi Payload ke Parent (queue-screening-gate) ─────────────────
  useEffect(() => {
    if (!onPayloadChange) return;

    const answers: Record<string, unknown> = {
      usia,
      no_hp: noHpDraft ? noHpDraft.trim() : null,
      // Identitas 1x (riwayat & perilaku) — gunakan nilai displayed (locked atau draft)
      riwayat_keluarga_penyakit: displayedRiwayatKeluarga,
      riwayat_diri_sendiri: displayedRiwayatDiri,
      perilaku_berisiko_diri_sendiri: displayedPerilakuBerisiko,
      // Section 1
      waktu_ke_posyandu: waktuKePosyandu,
      // Section 2: Barthel Index
      bab,
      bak,
      membersihkan_diri: membersihkanDiri,
      penggunaan_wc: penggunaanWc,
      makan_minum: makanMinum,
      bergerak,
      berjalan,
      berpakaian,
      naik_turun_tangga: naikTurunTangga,
      mandi,
      total_skor: totalSkor,
      tingkat_ketergantungan: tingkatKetergantungan,
      is_wajib_rujuk: isWajibRujuk,
      // Section 3
      edukasi,
      keterangan_edukasi: keteranganEdukasi,
      rujuk,
      keterangan_rujuk: keteranganRujuk,
    };

    const errors: string[] = [];

    // Validasi No. HP
    if (noHpError) {
      errors.push(noHpError);
    }

    // Validasi Section 1: Waktu ke Posyandu
    if (!waktuKePosyandu) {
      errors.push("Waktu ke Posyandu wajib diisi.");
    } else {
      const todayEnd = new Date();
      todayEnd.setHours(23, 59, 59, 999);
      if (new Date(waktuKePosyandu) > todayEnd) {
        errors.push("Tanggal maksimum yang diperbolehkan adalah tanggal hari ini.");
      }
    }

    // Validasi Section 2: Barthel Index (10 pertanyaan wajib dijawab)
    const allSection2Answered =
      bab !== null &&
      bak !== null &&
      membersihkanDiri !== null &&
      penggunaanWc !== null &&
      makanMinum !== null &&
      bergerak !== null &&
      berjalan !== null &&
      berpakaian !== null &&
      naikTurunTangga !== null &&
      mandi !== null;

    if (!allSection2Answered) {
      errors.push("Seluruh 10 pertanyaan pada Section 2 wajib dijawab.");
    }

    // Validasi Section 3: Edukasi dan Rujuk
    if (!edukasi) {
      errors.push("Pilihan Edukasi pada Section 3 wajib dipilih.");
    } else {
      if (edukasi === "Ya" && !keteranganEdukasi.trim()) {
        errors.push("Tulis edukasi yang diberikan wajib diisi.");
      }
      if (edukasi === "Tidak" && !keteranganEdukasi.trim()) {
        errors.push("Alasan mengapa tidak diberikan edukasi wajib diisi.");
      }
    }

    if (!rujuk) {
      errors.push("Pilihan Rujuk pada Section 3 wajib dipilih.");
    } else {
      if (rujuk === "Ya" && !keteranganRujuk.trim()) {
        errors.push("Tulis rujukan yang diberikan wajib diisi.");
      }
    }

    onPayloadChange({
      answers,
      kesimpulanRujukan: isWajibRujuk,
      indikatorTbcPositif: false,
      isValid: errors.length === 0,
      errors,
    });
  }, [
    onPayloadChange,
    usia,
    noHpDraft,
    noHpError,
    displayedRiwayatKeluarga,
    displayedRiwayatDiri,
    displayedPerilakuBerisiko,
    waktuKePosyandu,
    bab,
    bak,
    membersihkanDiri,
    penggunaanWc,
    makanMinum,
    bergerak,
    berjalan,
    berpakaian,
    naikTurunTangga,
    mandi,
    totalSkor,
    tingkatKetergantungan,
    isWajibRujuk,
    edukasi,
    keteranganEdukasi,
    rujuk,
    keteranganRujuk,
  ]);

  return (
    <div className="space-y-6">
      {/* ================================================================
       * Identitas
       * (K3_Aks.md §Identitas)
       * ================================================================ */}
      <FormSection title="Identitas">
        <FormField>
          <div className="grid gap-3 md:grid-cols-2">
            <AutoFillLockedField
              id="identitas-aks-nama"
              label="Nama"
              value={nama || "-"}
            />
            <AutoFillLockedField
              id="identitas-aks-jenis-kelamin"
              label="Jenis Kelamin"
              value={formatJenisKelamin(jenisKelamin)}
            />
            <AutoFillLockedField
              id="identitas-aks-nik"
              label="NIK"
              value={nik || "-"}
            />
            <AutoFillLockedField
              id="identitas-aks-tanggal-lahir"
              label="Tanggal Lahir"
              value={formatTanggalDisplay(tanggalLahir)}
            />
            <AutoFillLockedField
              id="identitas-aks-usia"
              label="Usia"
              value={typeof usia === "number" ? `${usia} tahun` : "-"}
            />
            <AutoFillLockedField
              id="identitas-aks-status-pernikahan"
              label="Status Pernikahan"
              value={formatStatusPernikahan(statusPernikahan)}
            />
            <AutoFillLockedField
              id="identitas-aks-rt-rw"
              label="RT/RW"
              value={rtRw || "-"}
            />

            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
              No. HP
              <Input
                id="identitas-aks-no-hp"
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
                placeholder={isNoHpEditable ? "Opsional" : undefined}
              />
              {noHpError ? (
                <span className="text-xs text-destructive">{noHpError}</span>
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
              {RIWAYAT_KELUARGA_PENYAKIT_K3_AKS_OPTIONS.map((option) => (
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
              {RIWAYAT_DIRI_SENDIRI_K3_AKS_OPTIONS.map((option) => (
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
                idPrefix="aks-riwayat-perilaku"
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
       * Section 1: Waktu ke Posyandu
       * (K3_Aks.md §Section 1)
       * ================================================================ */}
      <FormSection title="Section 1">
        <FormField>
          <div className="grid gap-1.5 w-full text-sm font-medium text-foreground">
            <div className="flex items-center justify-between gap-3 w-full">
              <label htmlFor="aks-waktu-ke-posyandu">
                1. Waktu ke Posyandu
              </label>
              <Badge data-badge="auto-fill" variant="info" className="text-[10px] font-bold text-black">
                Terisi Otomatis
              </Badge>
            </div>
            <div className="max-w-xs space-y-1.5">
              <DatepickerDMY
                id="aks-waktu-ke-posyandu"
                disabled
                value={waktuKePosyandu}
                max={todayIso}
                onChange={handleTanggalChange}
                hasError={Boolean(tanggalError)}
                placeholder="Pilih tanggal kunjungan..."
                ariaLabel="Waktu ke Posyandu (tanggal/bulan/tahun)"
              />
              <p className="text-xs text-muted-foreground font-normal">
                Terisi otomatis dengan tanggal hari ini
              </p>
              {tanggalError ? (
                <p className="text-xs font-medium text-destructive">{tanggalError}</p>
              ) : null}
            </div>
          </div>
        </FormField>
      </FormSection>

      {/* ================================================================
       * Section 2: Barthel Index (Aktivitas Kehidupan Sehari-hari / AKS)
       * (K3_Aks.md §Section 2)
       * ================================================================ */}
      <FormSection title="Section 2">
        {/* Helper Text & Titik Indikator Otomatis */}
        <FormField>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3">
            <HelperText>
              Jika hasil perhitungan skor &lt;20, maka sasaran wajib dirujuk
            </HelperText>
            <div data-referral-indicator="aks" className="flex items-center gap-2 shrink-0">
              <div
                className={cn(
                  "size-3 shrink-0 rounded-full",
                  isWajibRujuk ? "bg-red-500" : "bg-green-500",
                )}
              />
              <span className="text-xs font-bold text-foreground">
                {isWajibRujuk ? "Wajib Rujuk!" : "Tidak Wajib Rujuk"}
              </span>
            </div>
          </div>
        </FormField>

        {/* 1. Mengendalikan rangsang Buang Air Besar (BAB) */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Mengendalikan rangsang Buang Air Besar (BAB)
            </span>
            <ChoiceChipGroup
              label="Mengendalikan rangsang Buang Air Besar (BAB)"
              className="flex flex-col items-start gap-2"
            >
              {AKS_BAB_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={bab === opt}
                  onToggle={() => setBab((prev) => (prev === opt ? null : opt))}
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 2. Mengendalikan rangsang Buang Air Kecil (BAK) */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Mengendalikan rangsang Buang Air Kecil (BAK)
            </span>
            <ChoiceChipGroup
              label="Mengendalikan rangsang Buang Air Kecil (BAK)"
              className="flex flex-col items-start gap-2"
            >
              {AKS_BAK_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={bak === opt}
                  onToggle={() => setBak((prev) => (prev === opt ? null : opt))}
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 3. Membersihkan diri */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              3. Membersihkan diri (mencuci wajah, menyikat rambut, mencukur kumis, sikat gigi)
            </span>
            <ChoiceChipGroup
              label="Membersihkan diri"
              className="flex flex-col items-start gap-2"
            >
              {AKS_MEMBERSIHKAN_DIRI_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={membersihkanDiri === opt}
                  onToggle={() =>
                    setMembersihkanDiri((prev) => (prev === opt ? null : opt))
                  }
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 4. Penggunaan WC */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              4. Penggunaan WC (keluar masuk WC, melepas/memakai celana, cebok, menyiram)
            </span>
            <ChoiceChipGroup
              label="Penggunaan WC"
              className="flex flex-col items-start gap-2"
            >
              {AKS_PENGGUNAAN_WC_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={penggunaanWc === opt}
                  onToggle={() =>
                    setPenggunaanWc((prev) => (prev === opt ? null : opt))
                  }
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 5. Makan minum */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              5. Makan minum (jika makan harus berupa potongan, dianggap dibantu)
            </span>
            <ChoiceChipGroup
              label="Makan minum"
              className="flex flex-col items-start gap-2"
            >
              {AKS_MAKAN_MINUM_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={makanMinum === opt}
                  onToggle={() =>
                    setMakanMinum((prev) => (prev === opt ? null : opt))
                  }
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 6. Bergerak dari kursi roda ke tempat tidur dan sebaliknya */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              6. Bergerak dari kursi roda ke tempat tidur dan sebaliknya (termasuk duduk di tempat tidur)
            </span>
            <ChoiceChipGroup
              label="Bergerak dari kursi roda ke tempat tidur dan sebaliknya"
              className="flex flex-col items-start gap-2"
            >
              {AKS_BERGERAK_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={bergerak === opt}
                  onToggle={() =>
                    setBergerak((prev) => (prev === opt ? null : opt))
                  }
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 7. Berjalan di tempat rata */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              7. Berjalan di tempat rata (atau jika tidak bisa berjalan, menjalankan kursi roda)
            </span>
            <ChoiceChipGroup
              label="Berjalan di tempat rata"
              className="flex flex-col items-start gap-2"
            >
              {AKS_BERJALAN_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={berjalan === opt}
                  onToggle={() =>
                    setBerjalan((prev) => (prev === opt ? null : opt))
                  }
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 8. Berpakaian */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              8. Berpakaian (termasuk memasang tali sepatu, Mengencangkan sabuk)
            </span>
            <ChoiceChipGroup
              label="Berpakaian"
              className="flex flex-col items-start gap-2"
            >
              {AKS_BERPAKAIAN_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={berpakaian === opt}
                  onToggle={() =>
                    setBerpakaian((prev) => (prev === opt ? null : opt))
                  }
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 9. Naik turun tangga */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              9. Naik turun tangga
            </span>
            <ChoiceChipGroup
              label="Naik turun tangga"
              className="flex flex-col items-start gap-2"
            >
              {AKS_NAIK_TURUN_TANGGA_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={naikTurunTangga === opt}
                  onToggle={() =>
                    setNaikTurunTangga((prev) => (prev === opt ? null : opt))
                  }
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* 10. Mandi */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              10. Mandi
            </span>
            <ChoiceChipGroup
              label="Mandi"
              className="flex flex-col items-start gap-2"
            >
              {AKS_MANDI_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={mandi === opt}
                  onToggle={() => setMandi((prev) => (prev === opt ? null : opt))}
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/* Hasil Perhitungan Skor Total */}
        <FormField>
          <div className="rounded-md border bg-card p-3">
            <span className="text-sm font-medium text-foreground">
              Total Skor Barthel Index:{" "}
              {totalSkor !== null ? (
                <strong className="text-base text-primary">{totalSkor} / 20</strong>
              ) : (
                <span className="text-muted-foreground italic">
                  (Lengkapi 10 pertanyaan Section 2 untuk melihat total skor)
                </span>
              )}
            </span>
          </div>
        </FormField>

        {/* 11. Tingkat Ketergantungan (M/R/S/B/T) */}
        <FormField>
          <div className="grid gap-1.5 pt-2 border-t">
            <span className="text-sm font-medium text-foreground">
              11. Tingkat Ketergantungan (M/R/S/B/T)
            </span>
            <p className="text-xs text-muted-foreground">
              Sistem secara otomatis mengisi pilihan berikut setelah kader mengisi semua pertanyaan Section 2:
            </p>
            <ChoiceChipGroup
              label="Tingkat Ketergantungan (M/R/S/B/T)"
              className="flex flex-wrap gap-2"
            >
              {TINGKAT_KETERGANTUNGAN_AKS_OPTIONS.map((opt) => {
                const isSelected = tingkatKetergantungan === opt;
                return (
                  <ChoiceChip
                    key={opt}
                    selected={isSelected}
                    onToggle={() => {
                      // Diisi secara otomatis oleh sistem, pilihan user tidak mengubah hasil kalkulasi otomatis
                    }}
                  >
                    {opt}
                  </ChoiceChip>
                );
              })}
            </ChoiceChipGroup>
            {tingkatKetergantungan ? (
              <p className="text-xs text-muted-foreground">
                Tingkat ketergantungan terhitung: <strong>{tingkatKetergantungan}</strong>
              </p>
            ) : null}
          </div>
        </FormField>
      </FormSection>

      {/* ================================================================
       * Section 3: Edukasi dan Rujuk
       * (K3_Aks.md §Section 3)
       * ================================================================ */}
      <FormSection title="Section 3">
        {/* 1. Edukasi */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Edukasi
            </span>
            <ChoiceChipGroup label="Edukasi">
              {EDUKASI_RUJUK_AKS_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={edukasi === opt}
                  onToggle={() => {
                    setEdukasi((prev) => (prev === opt ? null : opt));
                    setKeteranganEdukasi("");
                  }}
                >
                  {opt}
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
                id="aks-s3-edukasi-ya"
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
                id="aks-s3-edukasi-tidak"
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
            <ChoiceChipGroup label="Rujuk">
              {EDUKASI_RUJUK_AKS_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={rujuk === opt}
                  onToggle={() => {
                    setRujuk((prev) => (prev === opt ? null : opt));
                    setKeteranganRujuk("");
                  }}
                >
                  {opt}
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
                id="aks-s3-rujuk-ya"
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
                id="aks-s3-rujuk-tidak"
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
