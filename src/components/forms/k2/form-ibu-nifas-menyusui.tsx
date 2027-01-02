"use client";

import { useEffect, useRef, useState } from "react";

import { AutoFillField } from "@/components/ui/auto-fill-field";
import { Badge } from "@/components/ui/badge";
import { ChoiceChip, ChoiceChipGroup } from "@/components/ui/choice-chip";
import { FormField, FormSection } from "@/components/ui/form-section";
import { HelperText } from "@/components/ui/helper-text";
import { Input } from "@/components/ui/input";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import { Textarea } from "@/components/ui/textarea";
import { cn, getTodayJakartaDateString } from "@/lib/utils";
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
  CARA_PERSALINAN_OPTIONS,
  type CaraPersalinanOption,
  type IdentitasData1xPersalinanInput,
  type SesuaiKurvaOption,
  KEK_OPTIONS,
  type KekOption,
  evaluasiIndikatorSection2IbuNifasMenyusui,
  YA_TIDAK_OPTIONS,
  type YaTidakOption,
  evaluasiIndikatorSection3IbuNifasMenyusui,
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui,
  evaluasiKesimpulanRujukanIbuNifasMenyusui,
} from "@/lib/validations/k2-ibu-nifas-menyusui";

// ─── Data 1x Manual — Aturan Pengisian Data Persalinan ────────────────────────
//
// Data Anak Ke, Tempat Bersalin, Cara Persalinan, Berat Badan Sebelum Hamil,
// Tinggi Badan Sebelum Hamil, dan Tanggal Bersalin:
//   - Diisi secara manual hanya 1 kali pada saat skrining pertama.
//   - Setelah data tersimpan, sistem menampilkan data tersebut secara otomatis (statis)
//     pada setiap kunjungan selanjutnya sampai status medis sasaran berakhir.
//   - Pada Kunjungan Ke-2 dan seterusnya, kolom input otomatis berubah menjadi
//     teks biasa / read-only (terkunci).
//   - Setelah status medis berakhir, seluruh data tetap disimpan secara permanen
//     sebagai arsip riwayat medis dan tidak boleh dihapus oleh sistem.
// (K2_Ibu_NifasMenyusui.md §Identitas › Aturan Pengisian Data Persalinan)

// ─── Identitas Auto-fill Props ────────────────────────────────────────────────
//
// Field berikut ditarik otomatis dari master_warga dan bersifat read-only:
//   - nama
//   - nik
//   - tanggal_lahir
//   - usia   [WAJIB di-snapshot ke payload_jawaban saat Simpan]
//   - rt_rw
//
// Field berikut ditarik otomatis namun dapat dilengkapi secara manual:
//   - nama_pasangan (editable Textbox jika kosong; opsional)
//   - no_hp         (editable Textbox jika kosong; regex ^[0-9]+$; maks 15 digit; opsional)

export interface FormIbuNifasMenyusuiProps {
  queueId?: string;
  category?: QueueCategory;
  // ── Auto-fill dari master_warga ──────────────────────────────────────────
  nama: string;
  nik: string;
  tanggalLahir: string;
  /**
   * Usia warga saat ini dari master_warga.
   * Wajib di-snapshot ke payload_jawaban saat Simpan agar nilai permanen.
   * (K2_Ibu_NifasMenyusui.md §Identitas – Usia)
   */
  usia: number;
  rtRw: string;

  /**
   * Nama pasangan dari master_warga.
   * Jika null atau kosong, kader dapat melengkapi melalui Textbox.
   * Field opsional; form tetap dapat disimpan meskipun kosong.
   * (K2_Ibu_NifasMenyusui.md §Identitas – Nama Pasangan)
   */
  namaPasangan?: string | null;

  /**
   * No. HP dari master_warga.
   * Jika null atau kosong, kader dapat melengkapi melalui Textbox.
   * Validasi regex ^[0-9]+$; maksimal 15 digit; opsional/nullable.
   * (K2_Ibu_NifasMenyusui.md §Identitas – No. HP)
   */
  noHp?: string | null;

  // ── Data 1x Manual Persalinan ────────────────────────────────────────────
  /**
   * Data Persalinan 1x Manual dari kunjungan pertama.
   * null  = belum pernah diisi; kader mengisi pada kunjungan ini (kunjungan pertama).
   * non-null = sudah diisi; seluruh field terkunci (read-only).
   * (K2_Ibu_NifasMenyusui.md §Identitas › Aturan Pengisian Data Persalinan)
   */
  data1xManual: IdentitasData1xPersalinanInput | null;

  /**
   * Status medis sasaran (misal: "Ibu Nifas" | "Ibu Menyusui").
   * Digunakan untuk kontrol logika penguncian field Section 4 dan bypass Vitamin A.
   * (K2_Ibu_NifasMenyusui.md §Section 4)
   */
  statusMedis?: string | null;

  /** Data draf jawaban tersimpan dari Local Storage (Auto-save draft) */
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

// ─── Helper: Format tanggal ISO → dd/mm/yyyy ──────────────────────────────────
function formatTanggalDisplay(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  const dateOnly = isoDate.slice(0, 10);
  const [year, month, day] = dateOnly.split("-");
  return year && month && day ? `${day}/${month}/${year}` : isoDate;
}

// ─── Helper: Date → input[type=date] value (yyyy-mm-dd) ─────────────────────
function dateToInputValue(date: Date | null | undefined): string {
  if (!date) return "";
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

// ─── Komponen: Field read-only (terkunci) ────────────────────────────────────

/**
 * Menampilkan nilai Data 1x Manual dalam kondisi terkunci (read-only).
 * Digunakan pada kunjungan ke-2 dan seterusnya.
 * (K2_Ibu_NifasMenyusui.md §Identitas › Aturan Pengisian Data Persalinan — Kunjungan Ke-2 dst.)
 */
function LockedReadOnlyField({
  label,
  value,
  suffix,
}: Readonly<{
  label: string;
  value: string | number | null | undefined;
  suffix?: string;
}>) {
  const [showTooltip, setShowTooltip] = useState(false);
  const isTouchRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const displayValue =
    value !== null && value !== undefined ? String(value) : "—";

  useEffect(() => {
    if (!showTooltip) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setShowTooltip(false);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    return () => {
      document.removeEventListener("click", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
    };
  }, [showTooltip]);

  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-semibold text-foreground">{label}</span>
      <div
        ref={containerRef}
        className="relative flex items-center gap-2 cursor-not-allowed"
        onTouchStart={() => {
          isTouchRef.current = true;
        }}
        onMouseEnter={() => {
          if (!isTouchRef.current) {
            setShowTooltip(true);
          }
        }}
        onMouseLeave={() => {
          setShowTooltip(false);
          isTouchRef.current = false;
        }}
        onClick={(e) => {
          e.preventDefault();
          setShowTooltip((prev) => !prev);
          setTimeout(() => {
            isTouchRef.current = false;
          }, 400);
        }}
      >
        <Input
          type="text"
          readOnly
          aria-readonly="true"
          value={displayValue}
          onFocus={() => {
            if (!isTouchRef.current) {
              setShowTooltip(true);
            }
          }}
          onBlur={() => {
            setShowTooltip(false);
            isTouchRef.current = false;
          }}
          className="h-8 text-xs flex-1 bg-muted text-muted-foreground cursor-not-allowed"
        />
        {suffix && (
          <span className="shrink-0 text-xs text-muted-foreground select-none">
            {suffix}
          </span>
        )}

        {showTooltip && (
          <div
            role="tooltip"
            className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 z-50 mb-1.5 w-max max-w-[calc(100vw-2rem)] sm:max-w-none whitespace-normal sm:whitespace-nowrap rounded-md bg-gray-800 px-2.5 py-1 text-center text-xs font-medium text-white shadow-lg animate-in fade-in zoom-in-95 duration-150"
          >
            Diisi pada kunjungan pertama. Klik Edit Data Awal untuk mengubah.
            <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-800" />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Field auto-fill read-only dari master_warga (identitas).
 */
function AutoFillLockedField({
  label,
  value,
  className,
}: Readonly<{
  label: string;
  value: string | null | undefined;
  className?: string;
}>) {
  return (
    <label
      className={cn(
        "grid gap-1.5 text-sm font-semibold text-foreground",
        className,
      )}
    >
      {label}
      <Input
        type="text"
        readOnly
        aria-readonly="true"
        value={value ?? ""}
        className="h-8 text-xs bg-muted text-muted-foreground cursor-not-allowed"
      />
    </label>
  );
}

/**
 * Number input dengan label dan suffix (kg/cm).
 * Digunakan untuk field data persalinan 1x pada kunjungan pertama.
 */
function NumberInputWithSuffix({
  id,
  label,
  suffix,
  value,
  onChange,
  placeholder,
}: Readonly<{
  id: string;
  label: string;
  suffix: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}>) {
  return (
    <label
      htmlFor={id}
      className="grid gap-1.5 text-sm font-semibold text-foreground"
    >
      {label}
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          min={0}
          step="any"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-8 text-xs flex-1"
          placeholder={placeholder}
        />
        <span className="shrink-0 text-xs text-muted-foreground">{suffix}</span>
      </div>
    </label>
  );
}

/**
 * Form K2 Ibu Nifas/Menyusui — Section Identitas.
 *
 * Mengimplementasikan seluruh ketentuan K2_Ibu_NifasMenyusui.md §Identitas:
 *
 * 1. Auto-fill field dari master_warga (read-only):
 *    Nama, NIK, Tanggal Lahir, Usia (snapshot), RT/RW.
 *
 * 2. Auto-fill field yang dapat dilengkapi manual:
 *    Nama Pasangan (opsional), No. HP (opsional, regex numerik, maks 15 digit).
 *
 * 3. Data Persalinan 1x Manual (hanya kunjungan pertama, read-only setelahnya):
 *    Anak Ke (Number Input), Tempat Bersalin (Textbox),
 *    Cara Persalinan (Dropdown: Normal | Persalinan dengan tindakan),
 *    Berat Badan Sebelum Hamil (Number Input, suffix kg),
 *    Tinggi Badan Sebelum Hamil (Number Input, suffix cm),
 *    Tanggal Bersalin (Datepicker, format tanggal/bulan/tahun).
 */
export function FormIbuNifasMenyusui({
  queueId,
  category,
  nama,
  nik,
  tanggalLahir,
  usia,
  rtRw,
  namaPasangan: namaPasanganProp,
  noHp: noHpProp,
  data1xManual,
  statusMedis,
  draftAnswers,
  onPayloadChange,
  onEditStateChange,
  onRiwayatDataAwalSaved,
  onRequirePetugas,
}: Readonly<FormIbuNifasMenyusuiProps>) {
  // State lokal data awal persalinan agar UI langsung terbarui setelah koreksi disimpan
  const [savedData1x, setSavedData1x] = useState<IdentitasData1xPersalinanInput | null>(
    data1xManual,
  );
  const [isEditingDataAwal, setIsEditingDataAwal] = useState(false);
  const [isSavingDataAwal, setIsSavingDataAwal] = useState(false);
  const [dataAwalFeedback, setDataAwalFeedback] = useState<RiwayatDataAwalFeedback | null>(null);

  useEffect(() => {
    if (!isEditingDataAwal) {
      setSavedData1x(data1xManual);
    }
  }, [isEditingDataAwal, data1xManual]);

  useEffect(() => {
    return () => {
      onEditStateChange?.("K2_IBU_NIFAS_MENYUSUI_DATA_AWAL", false);
    };
  }, [onEditStateChange]);

  const isPersistedData1x = savedData1x !== null;

  // Default terkunci pada kunjungan ke-2+; terbuka saat kunjungan ke-1 atau mode Edit Data Awal aktif.
  const isData1xLocked = isPersistedData1x && !isEditingDataAwal;

  // ─── State: Nama Pasangan ─────────────────────────────────────────────────
  //
  // Ditarik otomatis dari master_warga.
  // Jika namaPasangan dari master_warga kosong, kader dapat melengkapi manual.
  // Field opsional; form tetap dapat disimpan meskipun kosong.
  // (K2_Ibu_NifasMenyusui.md §Identitas – Nama Pasangan)
  const [namaPasanganDraft, setNamaPasanganDraft] = useState<string>(
    () => (draftAnswers?.nama_pasangan as string) ?? (namaPasanganProp ?? ""),
  );

  // Apakah field Nama Pasangan dapat diedit:
  // true apabila nilai dari master_warga kosong/null (kader perlu melengkapi).
  const isNamaPasanganEditable = !namaPasanganProp;

  // ─── State: No. HP ────────────────────────────────────────────────────────
  //
  // Ditarik otomatis dari master_warga.
  // Jika no_hp dari master_warga kosong, kader dapat melengkapi manual.
  // Validasi: regex ^[0-9]+$; maksimal 15 digit; opsional.
  // Input type="text" untuk mencegah hilangnya angka nol di depan.
  // (K2_Ibu_NifasMenyusui.md §Identitas – No. HP)
  const [noHpDraft, setNoHpDraft] = useState<string>(
    () => (draftAnswers?.no_hp as string) ?? (noHpProp ?? ""),
  );
  const [noHpError, setNoHpError] = useState<string>("");

  const isNoHpEditable = !noHpProp;

  function handleNoHpChange(val: string) {
    setNoHpDraft(val);
    if (val === "") {
      // Dibiarkan kosong — opsional, tidak memblokir submit.
      setNoHpError("");
    } else if (!/^[0-9]+$/.test(val)) {
      setNoHpError("No. HP hanya boleh berisi angka (0-9).");
    } else if (val.length > 15) {
      setNoHpError("No. HP maksimal 15 digit.");
    } else {
      setNoHpError("");
    }
  }

  // ─── State: Data 1x Manual Persalinan (kunjungan pertama saja) ───────────
  //
  // Semua field ini hanya aktif pada kunjungan pertama.
  // Setelah tersimpan (data1xManual !== null), semua field menjadi read-only.
  // (K2_Ibu_NifasMenyusui.md §Identitas › Aturan Pengisian Data Persalinan)

  // Anak Ke — Number Input.
  const [anakKeDraft, setAnakKeDraft] = useState<string>(
    () => (draftAnswers?.anak_ke != null ? String(draftAnswers.anak_ke) : ""),
  );

  // Tempat Bersalin — Textbox.
  const [tempatBersalinDraft, setTempatBersalinDraft] = useState<string>(
    () => (draftAnswers?.tempat_bersalin as string) ?? "",
  );

  // Cara Persalinan — Dropdown.
  const [caraPersalinanDraft, setCaraPersalinanDraft] =
    useState<CaraPersalinanOption | "">(
      () => (draftAnswers?.cara_persalinan as CaraPersalinanOption) ?? "",
    );

  // Berat Badan Sebelum Hamil — Number Input, suffix "kg".
  const [bbSebelumHamilDraft, setBbSebelumHamilDraft] = useState<string>(
    () => (draftAnswers?.bb_sebelum_hamil != null ? String(draftAnswers.bb_sebelum_hamil) : ""),
  );

  // Tinggi Badan Sebelum Hamil — Number Input, suffix "cm".
  const [tbSebelumHamilDraft, setTbSebelumHamilDraft] = useState<string>(
    () => (draftAnswers?.tb_sebelum_hamil != null ? String(draftAnswers.tb_sebelum_hamil) : ""),
  );

  // Tanggal Bersalin — Datepicker (input type="date"), format dd/mm/yyyy di UI.
  const [tanggalBersalinDraft, setTanggalBersalinDraft] = useState<string>(
    () => (draftAnswers?.tanggal_bersalin as string) ?? "",
  );

  function syncDraftFromSavedData1x(source: IdentitasData1xPersalinanInput | null) {
    setAnakKeDraft(source?.anak_ke != null ? String(source.anak_ke) : "");
    setTempatBersalinDraft(source?.tempat_bersalin ?? "");
    setCaraPersalinanDraft((source?.cara_persalinan ?? "") as CaraPersalinanOption | "");
    setBbSebelumHamilDraft(
      source?.bb_sebelum_hamil != null ? String(source.bb_sebelum_hamil) : "",
    );
    setTbSebelumHamilDraft(
      source?.tb_sebelum_hamil != null ? String(source.tb_sebelum_hamil) : "",
    );
    setTanggalBersalinDraft(
      source?.tanggal_bersalin ? dateToInputValue(source.tanggal_bersalin) : "",
    );
  }

  function handleStartEditDataAwal() {
    syncDraftFromSavedData1x(savedData1x);
    setDataAwalFeedback(null);
    setIsEditingDataAwal(true);
    onEditStateChange?.("K2_IBU_NIFAS_MENYUSUI_DATA_AWAL", true);
  }

  function handleCancelEditDataAwal() {
    syncDraftFromSavedData1x(savedData1x);
    setDataAwalFeedback(null);
    setIsEditingDataAwal(false);
    onEditStateChange?.("K2_IBU_NIFAS_MENYUSUI_DATA_AWAL", false);
  }

  async function handleSaveDataAwal() {
    if (!queueId || !category || isSavingDataAwal) return;
    setDataAwalFeedback(null);

    const parsedAnakKe = anakKeDraft.trim() ? Number(anakKeDraft.trim()) : null;
    const cleanedTempat = tempatBersalinDraft.trim() ? tempatBersalinDraft.trim() : null;
    const parsedCara: CaraPersalinanOption | null = caraPersalinanDraft
      ? caraPersalinanDraft
      : null;
    const parsedBb = bbSebelumHamilDraft.trim()
      ? Number(bbSebelumHamilDraft.trim().replace(",", "."))
      : null;
    const parsedTb = tbSebelumHamilDraft.trim()
      ? Number(tbSebelumHamilDraft.trim().replace(",", "."))
      : null;
    const parsedTgl = tanggalBersalinDraft.trim() ? tanggalBersalinDraft.trim() : null;

    if (
      parsedAnakKe !== null &&
      (!Number.isInteger(parsedAnakKe) || parsedAnakKe < 1 || parsedAnakKe > 30)
    ) {
      setDataAwalFeedback({
        type: "error",
        message: "Anak Ke harus berupa bilangan bulat antara 1 sampai 30.",
      });
      return;
    }
    if (cleanedTempat !== null && cleanedTempat.length > 150) {
      setDataAwalFeedback({
        type: "error",
        message: "Tempat Bersalin maksimal 150 karakter.",
      });
      return;
    }
    if (parsedBb !== null && (!Number.isFinite(parsedBb) || parsedBb <= 0 || parsedBb > 300)) {
      setDataAwalFeedback({
        type: "error",
        message: "Berat Badan Sebelum Hamil harus lebih dari 0 dan maksimal 300 kg.",
      });
      return;
    }
    if (parsedTb !== null && (!Number.isFinite(parsedTb) || parsedTb <= 0 || parsedTb > 250)) {
      setDataAwalFeedback({
        type: "error",
        message: "Tinggi Badan Sebelum Hamil harus lebih dari 0 dan maksimal 250 cm.",
      });
      return;
    }
    if (parsedTgl !== null && parsedTgl > getTodayJakartaDateString()) {
      setDataAwalFeedback({
        type: "error",
        message: "Tanggal Bersalin tidak boleh melebihi tanggal hari ini.",
      });
      return;
    }
    if (
      parsedAnakKe === null &&
      cleanedTempat === null &&
      parsedCara === null &&
      parsedBb === null &&
      parsedTb === null &&
      parsedTgl === null
    ) {
      setDataAwalFeedback({
        type: "error",
        message: "Isi minimal satu data awal persalinan sebelum menyimpan.",
      });
      return;
    }

    setIsSavingDataAwal(true);
    const result = await saveRiwayatDataAwalClient(queueId, {
      category: "KLUSTER_2",
      blok: "K2_IBU_NIFAS_MENYUSUI_DATA_AWAL",
      data: {
        anak_ke: parsedAnakKe,
        tempat_bersalin: cleanedTempat,
        cara_persalinan: parsedCara,
        bb_sebelum_hamil: parsedBb,
        tb_sebelum_hamil: parsedTb,
        tanggal_bersalin: parsedTgl,
      },
    });
    setIsSavingDataAwal(false);

    if (!result.ok) {
      if (result.requiresPetugas) {
        onRequirePetugas?.();
      }
      setDataAwalFeedback({ type: "error", message: result.message });
      return;
    }

    if (result.payload.blok === "K2_IBU_NIFAS_MENYUSUI_DATA_AWAL") {
      setSavedData1x({
        anak_ke: result.payload.data.anak_ke,
        tempat_bersalin: result.payload.data.tempat_bersalin,
        cara_persalinan: result.payload.data.cara_persalinan,
        bb_sebelum_hamil: result.payload.data.bb_sebelum_hamil,
        tb_sebelum_hamil: result.payload.data.tb_sebelum_hamil,
        tanggal_bersalin: result.payload.data.tanggal_bersalin
          ? new Date(`${result.payload.data.tanggal_bersalin}T00:00:00.000Z`)
          : null,
      });
      onRiwayatDataAwalSaved?.(result.payload);
    }

    setIsEditingDataAwal(false);
    onEditStateChange?.("K2_IBU_NIFAS_MENYUSUI_DATA_AWAL", false);
    setDataAwalFeedback({
      type: "success",
      message: isPersistedData1x
        ? "Koreksi data awal persalinan berhasil disimpan."
        : "Data awal persalinan berhasil disimpan.",
    });
  }

  // ─── Format tanggal lahir untuk display ──────────────────────────────────
  const tanggalLahirDisplay = formatTanggalDisplay(tanggalLahir);

  // ─── Format tanggal bersalin tersimpan untuk display (kunjungan ke-2+) ──
  const tanggalBersalinDisplay = savedData1x?.tanggal_bersalin
    ? formatTanggalDisplay(dateToInputValue(savedData1x.tanggal_bersalin))
    : "—";

  // ─── State: Section 1 ─────────────────────────────────────────────────────────
  //
  // 1. Waktu ke Posyandu — Date picker
  //    - Representasi UI dari riwayat_pendaftaran.waktu_daftar.
  //    - Format: tanggal/bulan/tahun.
  //    - Default hari ini (today).
  //    - Backend wajib menerapkan validasi ketat. Melarang tanggal di masa depan.
  //    - Tanggal maksimal yang diperbolehkan adalah tanggal hari ini.
  // (K2_Ibu_NifasMenyusui.md §Section 1)
  const todayIso = getTodayJakartaDateString();
  const [waktuKePosyandu, setWaktuKePosyandu] = useState<string>(
    () => (draftAnswers?.waktu_ke_posyandu as string) || todayIso,
  );
  const [waktuKePosyanduError, setWaktuKePosyanduError] = useState<string>("");

  function handleWaktuKePosyanduChange(val: string) {
    setWaktuKePosyandu(val);
    if (!val) {
      setWaktuKePosyanduError("Waktu ke Posyandu wajib diisi.");
      return;
    }
    if (val > todayIso) {
      setWaktuKePosyanduError(
        "Tanggal maksimum yang diperbolehkan adalah tanggal hari ini.",
      );
    } else {
      setWaktuKePosyanduError("");
    }
  }

  // ─── State: Section 2 ─────────────────────────────────────────────────────────
  //
  // 1. Berat Badan — Number Input, suffix "kg".
  const [beratBadan, setBeratBadan] = useState<string>(
    () => (draftAnswers?.berat_badan != null ? String(draftAnswers.berat_badan) : ""),
  );

  // 2. Sesuai Kurva Buku KIA (evaluasi Berat Badan)
  //    Choice Chips horizontal single-select: Ya (Hijau) | Tidak (Merah).
  const [sesuaiKurvaBb, setSesuaiKurvaBb] =
    useState<SesuaiKurvaOption | null>(
      () => (draftAnswers?.sesuai_kurva_bb as SesuaiKurvaOption) || null,
    );

  // 3. LiLA — Number Input, suffix "cm".
  const [lila, setLila] = useState<string>(
    () => (draftAnswers?.lila != null ? String(draftAnswers.lila) : ""),
  );

  // 4. KEK — Choice Chips horizontal single-select; auto-select dari LiLA; manual override via AutoFillField.
  const draftKek = (draftAnswers?.kek as KekOption) || null;
  const [kekOverride, setKekOverride] = useState<KekOption | null>(() => draftKek);
  const [isKekOverrideActive, setIsKekOverrideActive] =
    useState<boolean>(() => {
      if (!draftKek) return false;
      const l = draftAnswers?.lila != null ? parseFloat(String(draftAnswers.lila)) : NaN;
      const expected = !isNaN(l) ? (l < 23.5 ? "< 23.5 cm" : "≥ 23.5 cm") : null;
      return expected !== draftKek;
    });

  // Nilai KEK auto:
  //   - LiLA < 23.5 cm → "< 23.5 cm"
  //   - LiLA ≥ 23.5 cm → "≥ 23.5 cm"
  //   - LiLA kosong/tidak valid → null (tidak ada yang terpilih)
  const lilaNum = parseFloat(lila);
  const kekAutoValue: KekOption | null =
    lila !== "" && !isNaN(lilaNum)
      ? lilaNum < 23.5
        ? "< 23.5 cm"
        : "≥ 23.5 cm"
      : null;

  const kekEffective: KekOption | null = isKekOverrideActive
    ? kekOverride
    : kekAutoValue;

  function handleLilaChange(val: string) {
    setLila(val);
    // Mengubah angka pada LiLA membatalkan status override pada KEK, mengunci kembali,
    // dan menghitung ulang nilai KEK berdasarkan angka LiLA yang baru.
    // Jika input LiLA dihapus atau kosong, Choice Chips kembali ke kondisi tidak ada yang terpilih.
    setIsKekOverrideActive(false);
    setKekOverride(null);
  }

  // 5. Sistole & Diastole — Number Input, suffix "mmHg".
  const [sistole, setSistole] = useState<string>(
    () => (draftAnswers?.sistole != null ? String(draftAnswers.sistole) : ""),
  );
  const [diastole, setDiastole] = useState<string>(
    () => (draftAnswers?.diastole != null ? String(draftAnswers.diastole) : ""),
  );

  // 6. Sesuai Kurva Buku KIA (evaluasi Sistole/Diastole)
  //    Choice Chips horizontal single-select: Ya (Hijau) | Tidak (Merah).
  const [sesuaiKurvaSistoleDiastole, setSesuaiKurvaSistoleDiastole] =
    useState<SesuaiKurvaOption | null>(
      () => (draftAnswers?.sesuai_kurva_sistole_diastole as SesuaiKurvaOption) || null,
    );

  // ─── Indikator Rujukan Otomatis Section 2 ─────────────────────────────────────
  //
  // Multi-parameter: Merah (Wajib Rujuk!) jika:
  //   - sesuai_kurva_bb === "Tidak", ATAU
  //   - sesuai_kurva_sistole_diastole === "Tidak", ATAU
  //   - kekEffective === "< 23.5 cm".
  // Hijau Daun Segar (Tidak Wajib Rujuk) jika seluruh kondisi pemicu di atas bernilai false.
  // (K2_Ibu_NifasMenyusui.md §Section 2 — Logika Sistem untuk Indikator)
  const isWajibRujukSection2 = evaluasiIndikatorSection2IbuNifasMenyusui({
    sesuai_kurva_bb: sesuaiKurvaBb,
    sesuai_kurva_sistole_diastole: sesuaiKurvaSistoleDiastole,
    kek: kekEffective,
  });

  // ─── State: Section 3 ─────────────────────────────────────────────────────────
  //
  // Gejala TBC:
  // 1. Batuk terus menerus (Ya/Tidak)
  // 2. Demam lebih dari ≥2 minggu (Ya/Tidak)
  // 3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut (Ya/Tidak)
  // 4. Kontak erat dengan Pasien TBC (Ya/Tidak)
  //
  // Indikator otomatis:
  // Merah (Wajib Rujuk!) jika count "Ya" >= 2; Hijau Daun Segar jika < 2.
  // (K2_Ibu_NifasMenyusui.md §Section 3)
  const [batukTerusMenerus, setBatukTerusMenerus] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.batuk_terus_menerus as YaTidakOption) || null,
    );
  const [demamLebih2Minggu, setDemamLebih2Minggu] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.demam_lebih_2_minggu as YaTidakOption) || null,
    );
  const [bbTidakNaikTurun2Bulan, setBbTidakNaikTurun2Bulan] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.bb_tidak_naik_turun_2_bulan as YaTidakOption) || null,
    );
  const [kontakEratTbc, setKontakEratTbc] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.kontak_erat_tbc as YaTidakOption) || null,
    );

  const isWajibRujukSection3 = evaluasiIndikatorSection3IbuNifasMenyusui({
    batuk_terus_menerus: batukTerusMenerus,
    demam_lebih_2_minggu: demamLebih2Minggu,
    bb_tidak_naik_turun_2_bulan: bbTidakNaikTurun2Bulan,
    kontak_erat_tbc: kontakEratTbc,
  });

  // ─── State: Section 4 ─────────────────────────────────────────────────────────
  //
  // 1. Ibu mendapatkan Vitamin A? (Ya/Tidak; jika Ya -> input jumlah kapsul)
  //    Selalu aktif baik untuk sasaran berstatus Ibu Nifas maupun Ibu Menyusui.
  // 2. Konsumsi Vitamin A? (Ya/Tidak)
  //    Selalu aktif dan dapat dipilih bebas baik untuk sasaran berstatus Ibu Nifas maupun Ibu Menyusui.
  // 3. Menyusui? (Ya/Tidak)
  // 4. Mengikuti KB Pasca Persalinan? (Ya/Tidak)
  // (K2_Ibu_NifasMenyusui.md §Section 4)
  const [ibuNifasDapatVitA, setIbuNifasDapatVitA] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.ibu_nifas_dapat_vit_a as YaTidakOption) || null,
    );
  const [jumlahKapsulVitA, setJumlahKapsulVitA] = useState<string>(
    () => (draftAnswers?.jumlah_kapsul_vit_a != null ? String(draftAnswers.jumlah_kapsul_vit_a) : ""),
  );
  const [konsumsiVitA, setKonsumsiVitA] = useState<YaTidakOption | null>(
    () => (draftAnswers?.konsumsi_vit_a as YaTidakOption) || null,
  );
  const [menyusui, setMenyusui] = useState<YaTidakOption | null>(
    () => (draftAnswers?.menyusui as YaTidakOption) || null,
  );
  const [kbPascaPersalinan, setKbPascaPersalinan] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.kb_pasca_persalinan as YaTidakOption) || null,
    );

  function handleIbuNifasDapatVitAChange(val: YaTidakOption) {
    if (ibuNifasDapatVitA === val) {
      setIbuNifasDapatVitA(null);
      setJumlahKapsulVitA("");
    } else {
      setIbuNifasDapatVitA(val);
      if (val === "Tidak") {
        setJumlahKapsulVitA("");
      }
    }
  }

  const isPemicuEdukasiSection4 =
    evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
      statusMedis,
      ibu_nifas_dapat_vit_a: ibuNifasDapatVitA,
      konsumsi_vit_a: konsumsiVitA,
      menyusui,
      kb_pasca_persalinan: kbPascaPersalinan,
    });

  // ─── State: Section 5 ─────────────────────────────────────────────────────────
  //
  // 1. Edukasi (Ya/Tidak)
  //    Jika "Ya" -> Text Area ("Tulis edukasi yang diberikan")
  //    Jika "Tidak" -> Text Area ("Tulis alasan mengapa tidak diberikan edukasi")
  // 2. Rujuk (Ya/Tidak)
  //    Jika "Ya" -> Text Area ("Tulis rujukan yang diberikan")
  //    Jika "Tidak" -> Text Area ("Alasan/Keterangan (opsional)")
  // (K2_Ibu_NifasMenyusui.md §Section 5)
  const [edukasi, setEdukasi] = useState<YaTidakOption | null>(
    () => (draftAnswers?.edukasi as YaTidakOption) || null,
  );
  const [keteranganEdukasi, setKeteranganEdukasi] = useState<string>(
    () => (draftAnswers?.keterangan_edukasi as string) || "",
  );

  const [rujuk, setRujuk] = useState<YaTidakOption | null>(
    () => (draftAnswers?.rujuk as YaTidakOption) || null,
  );
  const [keteranganRujuk, setKeteranganRujuk] = useState<string>(
    () => (draftAnswers?.keterangan_rujuk as string) || "",
  );

  useEffect(() => {
    const answers: Record<string, unknown> = {
      usia,
      nama_pasangan: namaPasanganDraft || null,
      no_hp: noHpDraft || null,
      anak_ke: isData1xLocked ? savedData1x?.anak_ke : (anakKeDraft ? parseInt(anakKeDraft, 10) : null),
      tempat_bersalin: isData1xLocked ? savedData1x?.tempat_bersalin : (tempatBersalinDraft || null),
      cara_persalinan: isData1xLocked ? savedData1x?.cara_persalinan : (caraPersalinanDraft || null),
      bb_sebelum_hamil: isData1xLocked ? savedData1x?.bb_sebelum_hamil : (bbSebelumHamilDraft ? parseFloat(bbSebelumHamilDraft.replace(",", ".")) : null),
      tb_sebelum_hamil: isData1xLocked ? savedData1x?.tb_sebelum_hamil : (tbSebelumHamilDraft ? parseFloat(tbSebelumHamilDraft.replace(",", ".")) : null),
      tanggal_bersalin: isData1xLocked ? (savedData1x?.tanggal_bersalin ? dateToInputValue(savedData1x.tanggal_bersalin) : null) : (tanggalBersalinDraft || null),
      waktu_ke_posyandu: waktuKePosyandu,
      berat_badan: beratBadan ? parseFloat(beratBadan.replace(",", ".")) : null,
      sesuai_kurva_bb: sesuaiKurvaBb,
      lila: lila ? parseFloat(lila.replace(",", ".")) : null,
      kek: kekEffective,
      sistole: sistole ? parseInt(sistole, 10) : null,
      diastole: diastole ? parseInt(diastole, 10) : null,
      sesuai_kurva_sistole_diastole: sesuaiKurvaSistoleDiastole,
      batuk_terus_menerus: batukTerusMenerus,
      demam_lebih_2_minggu: demamLebih2Minggu,
      bb_tidak_naik_turun_2_bulan: bbTidakNaikTurun2Bulan,
      kontak_erat_tbc: kontakEratTbc,
      ibu_nifas_dapat_vit_a: ibuNifasDapatVitA,
      jumlah_kapsul_vit_a: (ibuNifasDapatVitA === "Ya" && jumlahKapsulVitA) ? parseInt(jumlahKapsulVitA, 10) : null,
      konsumsi_vit_a: konsumsiVitA,
      menyusui,
      kb_pasca_persalinan: kbPascaPersalinan,
      edukasi,
      keterangan_edukasi: keteranganEdukasi || null,
      rujuk,
      keterangan_rujuk: keteranganRujuk || null,
    };

    const errors: string[] = [];
    if (!waktuKePosyandu) errors.push("Waktu ke Posyandu wajib diisi.");
    if (waktuKePosyanduError) errors.push(waktuKePosyanduError);
    if (noHpError) errors.push(noHpError);

    if (!isData1xLocked) {
      if (!anakKeDraft) errors.push("Anak Ke wajib diisi.");
      if (!tempatBersalinDraft.trim()) errors.push("Tempat bersalin wajib diisi.");
      if (!caraPersalinanDraft) errors.push("Cara persalinan wajib dipilih.");
      if (!bbSebelumHamilDraft) errors.push("BB Sebelum Hamil wajib diisi.");
      if (!tbSebelumHamilDraft) errors.push("TB Sebelum Hamil wajib diisi.");
      if (!tanggalBersalinDraft) errors.push("Tanggal bersalin wajib diisi.");
    }

    if (!beratBadan) errors.push("Berat badan wajib diisi.");
    if (!sesuaiKurvaBb) errors.push("Evaluasi kesesuaian kurva BB wajib dipilih.");
    if (!lila) errors.push("LiLA wajib diisi.");
    if (!kekEffective) errors.push("Status KEK wajib terisi.");
    if (!sistole || !diastole) errors.push("Tekanan darah (sistole & diastole) wajib diisi.");
    if (!sesuaiKurvaSistoleDiastole) errors.push("Evaluasi kesesuaian kurva tekanan darah wajib dipilih.");

    if (!batukTerusMenerus || !demamLebih2Minggu || !bbTidakNaikTurun2Bulan || !kontakEratTbc) {
      errors.push("Seluruh pertanyaan skrining TBC pada Section 3 wajib dijawab.");
    }

    if (!ibuNifasDapatVitA) {
      errors.push("Pertanyaan mendapatkan Vitamin A wajib dipilih.");
    }
    if (ibuNifasDapatVitA === "Ya" && !jumlahKapsulVitA) {
      errors.push("Jumlah kapsul Vitamin A wajib diisi.");
    }
    if (!konsumsiVitA) {
      errors.push("Pertanyaan konsumsi Vitamin A wajib dipilih.");
    }

    if (!menyusui) errors.push("Pertanyaan menyusui wajib dipilih.");
    if (!kbPascaPersalinan) errors.push("Pertanyaan KB pasca persalinan wajib dipilih.");

    if (!edukasi) {
      errors.push("Pilihan edukasi pada Section 5 wajib dipilih.");
    } else if (!keteranganEdukasi.trim()) {
      errors.push("Keterangan edukasi pada Section 5 wajib diisi.");
    }

    if (!rujuk) {
      errors.push("Pilihan rujuk pada Section 5 wajib dipilih.");
    } else if (rujuk === "Ya" && !keteranganRujuk.trim()) {
      errors.push("Keterangan rujukan pada Section 5 wajib diisi jika memilih Ya.");
    }

    const { kesimpulanRujukan, indikatorTbcPositif } = evaluasiKesimpulanRujukanIbuNifasMenyusui(answers);

    onPayloadChange?.({
      answers,
      kesimpulanRujukan,
      indikatorTbcPositif,
      isValid: errors.length === 0,
      errors,
    });
  }, [
    usia, namaPasanganDraft, noHpDraft, noHpError,
    isData1xLocked, savedData1x, anakKeDraft, tempatBersalinDraft, caraPersalinanDraft,
    bbSebelumHamilDraft, tbSebelumHamilDraft, tanggalBersalinDraft,
    waktuKePosyandu, waktuKePosyanduError,
    beratBadan, sesuaiKurvaBb, lila, kekEffective, sistole, diastole, sesuaiKurvaSistoleDiastole,
    batukTerusMenerus, demamLebih2Minggu, bbTidakNaikTurun2Bulan, kontakEratTbc,
    ibuNifasDapatVitA, jumlahKapsulVitA, konsumsiVitA,
    menyusui, kbPascaPersalinan, edukasi, keteranganEdukasi, rujuk, keteranganRujuk,
    onPayloadChange,
  ]);

  return (
    <div className="space-y-3">
      {/*
       * Section Identitas — Auto-fill dari master_warga
       * (K2_Ibu_NifasMenyusui.md §Identitas)
       */}
      <FormSection title="Identitas">
        {/*
         * Field auto-fill (read-only): Nama, NIK, Tanggal Lahir, RT/RW
         * (Field Usia tidak ditampilkan pada antarmuka agar kolom RT/RW dapat naik ke sebelah kanan Tanggal Lahir,
         * namun nilai usia tetap dipertahankan dan di-snapshot ke payload_jawaban).
         * (K2_Ibu_NifasMenyusui.md §Identitas)
         */}
        <FormField>
          <div className="grid gap-3 md:grid-cols-2">
            <AutoFillLockedField label="Nama" value={nama} />
            <AutoFillLockedField label="NIK" value={nik} />
            <AutoFillLockedField
              label="Tanggal Lahir"
              value={tanggalLahirDisplay}
            />
            <AutoFillLockedField label="RT/RW" value={rtRw} />
          </div>
        </FormField>

        {/*
         * Nama Pasangan & No. HP:
         * Kolom input "No. HP" dinaikkan agar posisinya berada di sebelah kanan dan sejajar
         * dengan kolom "Nama Pasangan" pada tampilan desktop (menggunakan grid 2 kolom / md:grid-cols-2).
         * (K2_Ibu_NifasMenyusui.md §Identitas – Nama Pasangan & No. HP)
         */}
        <FormField>
          <div className="grid gap-3 md:grid-cols-2">
            {/* Nama Pasangan: auto-fill; editable Textbox jika kosong; opsional. */}
            <label className="grid gap-1.5 text-sm font-medium text-foreground">
              Nama Pasangan
              <Input
                id="identitas-nama-pasangan"
                type="text"
                value={namaPasanganDraft}
                readOnly={!isNamaPasanganEditable}
                aria-readonly={!isNamaPasanganEditable}
                maxLength={100}
                onChange={(event) => setNamaPasanganDraft(event.target.value)}
                className={cn(
                  "h-8 text-xs",
                  !isNamaPasanganEditable &&
                  "bg-muted text-muted-foreground cursor-not-allowed",
                )}
                placeholder={isNamaPasanganEditable ? "Opsional" : ""}
              />
            </label>

            {/* No. HP: auto-fill; editable Textbox jika kosong; regex ^[0-9]+$; modifier opsional; type text; maks 15 digit. */}
            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
              No. HP
              <Input
                id="identitas-no-hp"
                type="text"
                value={noHpDraft}
                readOnly={!isNoHpEditable}
                aria-readonly={!isNoHpEditable}
                maxLength={15}
                inputMode="numeric"
                pattern="[0-9]*"
                onChange={(event) => handleNoHpChange(event.target.value)}
                className={cn(
                  "h-8 text-xs",
                  !isNoHpEditable &&
                  "bg-muted text-muted-foreground cursor-not-allowed",
                )}
                placeholder={isNoHpEditable ? "Opsional" : ""}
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
         * Data Persalinan 1x Manual:
         *   Aturan: diisi manual hanya 1x pada saat skrining pertama.
         *   Kunjungan ke-2+: seluruh field menjadi read-only (terkunci).
         * (K2_Ibu_NifasMenyusui.md §Identitas › Aturan Pengisian Data Persalinan)
         */}
        <FormField>
          <div className="grid gap-2.5">
            <span className="text-sm font-semibold text-foreground">
              Data Persalinan
            </span>

            <div className="grid gap-3 md:grid-cols-2">
              {/*
               * 1. Anak Ke — Number Input.
               * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
               */}
              {isData1xLocked ? (
                <LockedReadOnlyField
                  label="Anak Ke"
                  value={savedData1x?.anak_ke}
                />
              ) : (
                <label
                  htmlFor="persalinan-anak-ke"
                  className="grid gap-1.5 text-sm font-medium text-foreground"
                >
                  Anak Ke
                  <Input
                    id="persalinan-anak-ke"
                    type="number"
                    min={1}
                    step={1}
                    value={anakKeDraft}
                    onChange={(event) => setAnakKeDraft(event.target.value)}
                  />
                </label>
              )}

              {/*
               * 2. Tempat Bersalin — Textbox.
               * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
               */}
              {isData1xLocked ? (
                <LockedReadOnlyField
                  label="Tempat Bersalin"
                  value={savedData1x?.tempat_bersalin}
                />
              ) : (
                <label
                  htmlFor="persalinan-tempat"
                  className="grid gap-1.5 text-sm font-medium text-foreground"
                >
                  Tempat Bersalin
                  <Input
                    id="persalinan-tempat"
                    type="text"
                    value={tempatBersalinDraft}
                    onChange={(event) =>
                      setTempatBersalinDraft(event.target.value)
                    }
                  />
                </label>
              )}

              {/*
               * 3. Cara Persalinan — Dropdown.
               * Pilihan: Normal | Persalinan dengan tindakan.
               * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
               */}
              {isData1xLocked ? (
                <LockedReadOnlyField
                  label="Cara Persalinan"
                  value={savedData1x?.cara_persalinan}
                />
              ) : (
                <label
                  htmlFor="persalinan-cara"
                  className="grid gap-1.5 text-sm font-medium text-foreground"
                >
                  Cara Persalinan
                  <select
                    id="persalinan-cara"
                    value={caraPersalinanDraft}
                    onChange={(event) =>
                      setCaraPersalinanDraft(
                        event.target.value as CaraPersalinanOption | "",
                      )
                    }
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="">— Pilih cara persalinan —</option>
                    {CARA_PERSALINAN_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {/*
               * 4. Berat Badan Sebelum Hamil — Number Input, suffix "kg".
               * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
               */}
              {isData1xLocked ? (
                <LockedReadOnlyField
                  label="Berat Badan Sebelum Hamil"
                  value={savedData1x?.bb_sebelum_hamil}
                  suffix="kg"
                />
              ) : (
                <NumberInputWithSuffix
                  id="persalinan-bb-sebelum-hamil"
                  label="Berat Badan Sebelum Hamil"
                  suffix="kg"
                  value={bbSebelumHamilDraft}
                  onChange={setBbSebelumHamilDraft}
                  placeholder="Contoh: 50"
                />
              )}

              {/*
               * 5. Tinggi Badan Sebelum Hamil — Number Input, suffix "cm".
               * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
               */}
              {isData1xLocked ? (
                <LockedReadOnlyField
                  label="Tinggi Badan Sebelum Hamil"
                  value={savedData1x?.tb_sebelum_hamil}
                  suffix="cm"
                />
              ) : (
                <NumberInputWithSuffix
                  id="persalinan-tb-sebelum-hamil"
                  label="Tinggi Badan Sebelum Hamil"
                  suffix="cm"
                  value={tbSebelumHamilDraft}
                  onChange={setTbSebelumHamilDraft}
                  placeholder="Contoh: 165"
                />
              )}

              {/*
               * 6. Tanggal Bersalin — Datepicker, format tanggal/bulan/tahun.
               * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
               */}
              {isData1xLocked ? (
                <LockedReadOnlyField
                  label="Tanggal Bersalin"
                  value={tanggalBersalinDisplay}
                />
              ) : (
                <div className="grid gap-1.5 text-sm font-medium text-foreground">
                  <label htmlFor="persalinan-tanggal">Tanggal Bersalin</label>
                  <DatepickerDMY
                    id="persalinan-tanggal"
                    value={tanggalBersalinDraft}
                    onChange={(val) => setTanggalBersalinDraft(val)}
                    placeholder=""
                    ariaLabel="Tanggal Bersalin (tanggal/bulan/tahun)"
                    max={todayIso}
                  />
                </div>
              )}
            </div>

            {queueId && category ? (
              <RiwayatDataAwalControls
                idPrefix="nifas-data-awal"
                isPersisted={isPersistedData1x}
                isEditing={isEditingDataAwal}
                isSaving={isSavingDataAwal}
                requireConfirmation
                editLabel="Edit Data Awal"
                saveLabel="Simpan Data Awal"
                confirmTitle="Koreksi Data Awal Persalinan?"
                confirmDescription="Perubahan ini akan memperbarui data awal persalinan (anak ke, tempat dan cara persalinan, BB/TB sebelum hamil, serta tanggal bersalin) sebagai acuan kunjungan berikutnya. Arsip hasil kunjungan sebelumnya tidak akan berubah."
                feedback={dataAwalFeedback}
                onEdit={handleStartEditDataAwal}
                onCancel={handleCancelEditDataAwal}
                onSave={handleSaveDataAwal}
              />
            ) : null}
          </div>
        </FormField>
      </FormSection>

      {/* ====================================================================
       * Section 1
       * (K2_Ibu_NifasMenyusui.md §Section 1)
       * ==================================================================== */}
      <FormSection title="Section 1">
        {/*
         * 1. Waktu ke Posyandu — Date picker
         *    Format: tanggal/bulan/tahun.
         *    Default hari ini (today).
         *    Tanggal maksimal yang diperbolehkan adalah tanggal hari ini (masa depan dilarang).
         *    (K2_Ibu_NifasMenyusui.md §Section 1 — Waktu ke Posyandu)
         */}
        <FormField>
          <div className="grid gap-1.5 w-full text-sm font-medium text-foreground">
            <div className="flex items-center justify-between gap-3 w-full">
              <label htmlFor="waktu-ke-posyandu">1. Waktu ke Posyandu</label>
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
                onChange={handleWaktuKePosyanduChange}
                hasError={Boolean(waktuKePosyanduError)}
                placeholder="Pilih tanggal kunjungan..."
                ariaLabel="Waktu ke Posyandu (tanggal/bulan/tahun)"
              />
              <p className="text-xs text-muted-foreground font-normal">
                Terisi otomatis dengan tanggal hari ini
              </p>
              {waktuKePosyanduError && (
                <p role="alert" className="text-xs text-destructive font-normal">
                  {waktuKePosyanduError}
                </p>
              )}
            </div>
          </div>
        </FormField>
      </FormSection>

      {/* ====================================================================
       * Section 2
       * (K2_Ibu_NifasMenyusui.md §Section 2)
       * ==================================================================== */}
      <FormSection title="Section 2">
        {/*
         * Helper text & Titik Indikator Otomatis
         * "Jika hasil Tidak (Merah), maka sasaran wajib rujuk."
         * Di sebelahnya terdapat titik indikator otomatis (Merah / Hijau Daun Segar).
         * (K2_Ibu_NifasMenyusui.md §Section 2 — Helper text & Logika Sistem untuk Indikator)
         */}
        <FormField>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3">
            <HelperText>
              Jika hasil Tidak (Merah), maka sasaran wajib rujuk.
            </HelperText>
            <div data-referral-indicator="section-2" className="flex items-center gap-2 shrink-0">
              <div
                className={cn(
                  "size-3 shrink-0 rounded-full",
                  isWajibRujukSection2 ? "bg-red-500" : "bg-green-500",
                )}
              />
              <span className="text-xs font-bold text-foreground">
                {isWajibRujukSection2 ? "Wajib Rujuk!" : "Tidak Wajib Rujuk"}
              </span>
            </div>
          </div>
        </FormField>

        {/*
         * 1. Berat Badan — Number Input dengan suffix "kg".
         * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 1)
         */}
        <FormField>
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            1. Berat Badan
            <div className="flex items-center gap-2">
              <Input
                id="s2-berat-badan"
                type="number"
                min={0}
                step="any"
                value={beratBadan}
                onChange={(e) => setBeratBadan(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 50"
              />
              <span className="shrink-0 text-sm text-muted-foreground">kg</span>
            </div>
          </label>
        </FormField>

        {/*
         * 2. Sesuai Kurva Buku KIA (evaluasi Berat Badan)
         *    Choice Chips horizontal single-select: Ya (Hijau) | Tidak (Merah)
         *    (K2_Ibu_NifasMenyusui.md §Section 2 — No. 2)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Sesuai Kurva Buku KIA
            </span>
            <ChoiceChipGroup label="Sesuai Kurva Buku KIA — Berat Badan">
              <ChoiceChip
                selected={sesuaiKurvaBb === "Ya"}
                onToggle={() =>
                  setSesuaiKurvaBb((prev) => (prev === "Ya" ? null : "Ya"))
                }
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={sesuaiKurvaBb === "Tidak"}
                onToggle={() =>
                  setSesuaiKurvaBb((prev) => (prev === "Tidak" ? null : "Tidak"))
                }
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/*
         * 3. LiLA — Number Input dengan suffix "cm".
         * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 3)
         */}
        <FormField>
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            3. LiLA
            <div className="flex items-center gap-2">
              <Input
                id="s2-lila"
                type="number"
                min={0}
                step="any"
                value={lila}
                onChange={(e) => handleLilaChange(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 24"
              />
              <span className="shrink-0 text-sm text-muted-foreground">cm</span>
            </div>
          </label>
        </FormField>

        {/*
         * 4. KEK — Choice Chips horizontal single-select.
         *    Otomatis menentukan status KEK dari LiLA:
         *      - < 23.5 cm (Merah) jika LiLA < 23.5 cm
         *      - ≥ 23.5 cm (Hijau) jika LiLA ≥ 23.5 cm
         *    Manual override via Pop-Up Dialog "LAKUKAN PERUBAHAN OPSI?".
         *    Perubahan manual tidak memengaruhi angka LiLA.
         *    Jika LiLA kosong, Choice Chips kembali ke kondisi tidak ada yang terpilih.
         * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 4)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <AutoFillField
              label="4. KEK"
              isOverridden={isKekOverrideActive}
              onOverrideConfirm={() => setIsKekOverrideActive(true)}
              onManualChange={() => setIsKekOverrideActive(true)}
              allowOverride={kekAutoValue !== null}
            >
              {({ isEditable }) => (
                <ChoiceChipGroup label="KEK">
                  {KEK_OPTIONS.map((option) => (
                    <ChoiceChip
                      key={option}
                      selected={kekEffective === option}
                      onToggle={() => {
                        if (isEditable) {
                          setKekOverride((prev) => (prev === option ? null : option));
                          setIsKekOverrideActive(true);
                        }
                      }}
                      disabled={!isEditable && kekAutoValue !== null}
                    >
                      {option}
                    </ChoiceChip>
                  ))}
                </ChoiceChipGroup>
              )}
            </AutoFillField>
            {kekEffective !== null && (
              <p className="text-xs text-muted-foreground">
                {isKekOverrideActive
                  ? "Pilihan telah disesuaikan secara manual (override aktif)."
                  : "Terisi otomatis dari nilai LiLA (< 23.5 cm = Merah, ≥ 23.5 cm = Hijau)."}
              </p>
            )}
          </div>
        </FormField>

        {/*
         * 5. Sistole / Diastole — dua kolom Number Input terpisah disejajarkan
         *    dengan elemen "/" di antara keduanya dan suffix "mmHg".
         * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 5)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              5. Sistole / Diastole
            </span>
            <div className="flex items-center gap-2">
              <Input
                id="s2-sistole"
                type="number"
                min={0}
                step={1}
                value={sistole}
                onChange={(e) => setSistole(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 120"
              />
              <span
                aria-hidden="true"
                className="shrink-0 text-base font-medium text-muted-foreground"
              >
                /
              </span>
              <Input
                id="s2-diastole"
                type="number"
                min={0}
                step={1}
                value={diastole}
                onChange={(e) => setDiastole(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 80"
              />
              <span className="shrink-0 text-sm text-muted-foreground">mmHg</span>
            </div>
          </div>
        </FormField>

        {/*
         * 6. Sesuai Kurva Buku KIA (evaluasi Sistole/Diastole)
         *    Choice Chips horizontal single-select: Ya (Hijau) | Tidak (Merah)
         * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 6)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              6. Sesuai Kurva Buku KIA — Sistole/Diastole
            </span>
            <ChoiceChipGroup label="Sesuai Kurva Buku KIA — Sistole/Diastole">
              <ChoiceChip
                selected={sesuaiKurvaSistoleDiastole === "Ya"}
                onToggle={() =>
                  setSesuaiKurvaSistoleDiastole((prev) =>
                    prev === "Ya" ? null : "Ya"
                  )
                }
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={sesuaiKurvaSistoleDiastole === "Tidak"}
                onToggle={() =>
                  setSesuaiKurvaSistoleDiastole((prev) =>
                    prev === "Tidak" ? null : "Tidak"
                  )
                }
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        </FormField>
      </FormSection>

      {/* ====================================================================
       * Section 3
       * (K2_Ibu_NifasMenyusui.md §Section 3)
       * ==================================================================== */}
      <FormSection title="Section 3">
        {/*
         * Helper text & Titik Indikator Otomatis
         * "Jika 2 gejala terpenuhi, maka sasaran wajib rujuk."
         * Di sebelahnya terdapat titik indikator otomatis (Merah / Hijau Daun Segar).
         * (K2_Ibu_NifasMenyusui.md §Section 3 — Helper text & Logika Sistem untuk Indikator)
         */}
        <FormField>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3">
            <HelperText>
              Jika 2 gejala terpenuhi, maka sasaran wajib rujuk.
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
         * 1. Batuk terus menerus
         * Choice Chips horizontal, single-select: Ya | Tidak
         * (K2_Ibu_NifasMenyusui.md §Section 3 — No. 1)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Batuk terus menerus
            </span>
            <ChoiceChipGroup label="Batuk terus menerus">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={batukTerusMenerus === option}
                  onToggle={() =>
                    setBatukTerusMenerus((prev) =>
                      prev === option ? null : option
                    )
                  }
                >
                  {option}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/*
         * 2. Demam lebih dari ≥2 minggu
         * Choice Chips horizontal, single-select: Ya | Tidak
         * (K2_Ibu_NifasMenyusui.md §Section 3 — No. 2)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Demam lebih dari ≥2 minggu
            </span>
            <ChoiceChipGroup label="Demam lebih dari ≥2 minggu">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={demamLebih2Minggu === option}
                  onToggle={() =>
                    setDemamLebih2Minggu((prev) =>
                      prev === option ? null : option
                    )
                  }
                >
                  {option}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/*
         * 3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut
         * Choice Chips horizontal, single-select: Ya | Tidak
         * (K2_Ibu_NifasMenyusui.md §Section 3 — No. 3)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut
            </span>
            <ChoiceChipGroup label="Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={bbTidakNaikTurun2Bulan === option}
                  onToggle={() =>
                    setBbTidakNaikTurun2Bulan((prev) =>
                      prev === option ? null : option
                    )
                  }
                >
                  {option}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/*
         * 4. Kontak erat dengan Pasien TBC
         * Choice Chips horizontal, single-select: Ya | Tidak
         * (K2_Ibu_NifasMenyusui.md §Section 3 — No. 4)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              4. Kontak erat dengan Pasien TBC
            </span>
            <ChoiceChipGroup label="Kontak erat dengan Pasien TBC">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={kontakEratTbc === option}
                  onToggle={() =>
                    setKontakEratTbc((prev) =>
                      prev === option ? null : option
                    )
                  }
                >
                  {option}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>
      </FormSection>

      {/* ====================================================================
       * Section 4
       * (K2_Ibu_NifasMenyusui.md §Section 4)
       * ==================================================================== */}
      <FormSection title="Section 4">
        {/*
         * Helper text
         * “Jika tidak konsumsi Vitamin A, Menyusui, dan tidak mengikuti KB, maka berikan edukasi”.
         * (K2_Ibu_NifasMenyusui.md §Section 4 — Helper text)
         */}
        <FormField>
          <div className="rounded-md bg-muted p-3">
            <HelperText>
              Jika tidak konsumsi Vitamin A, Menyusui, dan tidak mengikuti KB, maka berikan edukasi.
            </HelperText>
            {isPemicuEdukasiSection4 && (
              <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                Kriteria terpenuhi: Berikan edukasi pada sasaran di Section 5.
              </p>
            )}
          </div>
        </FormField>

        {/*
         * 1. Ibu mendapatkan Vitamin A?
         * Choice Chips horizontal (Ya | Tidak).
         * Jika "Ya", berikan Number Input jumlah kapsul ("Tuliskan jumlah kapsul").
         * Selalu aktif untuk status medis Ibu Nifas maupun Ibu Menyusui.
         * (K2_Ibu_NifasMenyusui.md §Section 4 — No. 1)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Ibu mendapatkan Vitamin A?
            </span>
            <ChoiceChipGroup label="Ibu mendapatkan Vitamin A?">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={ibuNifasDapatVitA === option}
                  onToggle={() => {
                    handleIbuNifasDapatVitAChange(option);
                  }}
                >
                  {option}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>

            {/*
             * Jika memilih opsi "Ya", sistem memberikan Number Input.
             * Helper text: "Tuliskan jumlah kapsul".
             */}
            {ibuNifasDapatVitA === "Ya" && (
              <div className="mt-2 grid gap-1.5">
                <label
                  htmlFor="s4-jumlah-kapsul-vit-a"
                  className="text-sm font-medium text-foreground"
                >
                  Jumlah Kapsul
                </label>
                <Input
                  id="s4-jumlah-kapsul-vit-a"
                  type="number"
                  min={1}
                  step={1}
                  value={jumlahKapsulVitA}
                  onChange={(e) => setJumlahKapsulVitA(e.target.value)}
                  placeholder="Tuliskan jumlah kapsul"
                  className="max-w-xs"
                />
                <HelperText>Tuliskan jumlah kapsul</HelperText>
              </div>
            )}
          </div>
        </FormField>

        {/*
         * 2. Konsumsi Vitamin A?
         * Choice Chips horizontal (Ya | Tidak).
         * Selalu aktif dan dapat dipilih bebas baik untuk sasaran berstatus Ibu Nifas maupun Ibu Menyusui.
         * (K2_Ibu_NifasMenyusui.md §Section 4 — No. 2)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Konsumsi Vitamin A?
            </span>
            <ChoiceChipGroup label="Konsumsi Vitamin A?">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={konsumsiVitA === option}
                  onToggle={() => {
                    setKonsumsiVitA((prev) =>
                      prev === option ? null : option
                    );
                  }}
                >
                  {option}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/*
         * 3. Menyusui?
         * Choice Chips horizontal, single-select: Ya | Tidak
         * (K2_Ibu_NifasMenyusui.md §Section 4 — No. 3)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              3. Menyusui?
            </span>
            <ChoiceChipGroup label="Menyusui?">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={menyusui === option}
                  onToggle={() =>
                    setMenyusui((prev) => (prev === option ? null : option))
                  }
                >
                  {option}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {/*
         * 4. Mengikuti KB Pasca Persalinan?
         * Choice Chips horizontal, single-select: Ya | Tidak
         * (K2_Ibu_NifasMenyusui.md §Section 4 — No. 4)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              4. Mengikuti KB Pasca Persalinan?
            </span>
            <ChoiceChipGroup label="Mengikuti KB Pasca Persalinan?">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={kbPascaPersalinan === option}
                  onToggle={() =>
                    setKbPascaPersalinan((prev) =>
                      prev === option ? null : option
                    )
                  }
                >
                  {option}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>
      </FormSection>

      {/* ====================================================================
       * Section 5
       * (K2_Ibu_NifasMenyusui.md §Section 5)
       * ==================================================================== */}
      <FormSection title="Section 5">
        {/*
         * 1. Edukasi
         * Choice Chips horizontal, single-select: Ya | Tidak
         * Jika "Ya" -> Text Area, helper text: “Tulis edukasi yang diberikan”
         * Jika "Tidak" -> Text Area, helper text: “Tulis alasan mengapa tidak diberikan edukasi”
         * (K2_Ibu_NifasMenyusui.md §Section 5 — No. 1)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Edukasi
            </span>
            <ChoiceChipGroup label="Edukasi">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={edukasi === option}
                  onToggle={() => {
                    setEdukasi((prev) => {
                      if (prev === option) {
                        setKeteranganEdukasi("");
                        return null;
                      }
                      setKeteranganEdukasi("");
                      return option;
                    });
                  }}
                >
                  {option}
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
                id="s5-edukasi-ya"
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
                id="s5-edukasi-tidak"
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
         * Choice Chips horizontal, single-select: Ya | Tidak
         * Jika "Ya" -> Text Area, helper text: “Tulis rujukan yang diberikan”
         * Jika "Tidak" -> Text Area, helper text: “Alasan/Keterangan (opsional)”
         * (K2_Ibu_NifasMenyusui.md §Section 5 — No. 2)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Rujuk
            </span>
            <ChoiceChipGroup label="Rujuk">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={rujuk === option}
                  onToggle={() => {
                    setRujuk((prev) => {
                      if (prev === option) {
                        setKeteranganRujuk("");
                        return null;
                      }
                      setKeteranganRujuk("");
                      return option;
                    });
                  }}
                >
                  {option}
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
                id="s5-rujuk-ya"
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
                id="s5-rujuk-tidak"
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
