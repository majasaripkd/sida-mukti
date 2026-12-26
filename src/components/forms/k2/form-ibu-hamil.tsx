"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Lock } from "lucide-react";
import { AutoFillField } from "@/components/ui/auto-fill-field";
import { Badge } from "@/components/ui/badge";
import { ChoiceChip, ChoiceChipGroup } from "@/components/ui/choice-chip";
import { FormField, FormSection } from "@/components/ui/form-section";
import { HelperText } from "@/components/ui/helper-text";
import { Input } from "@/components/ui/input";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import { Textarea } from "@/components/ui/textarea";
import { hitungUsiaKehamilanSaatIni } from "@/lib/kehamilan";
import {
  JARAK_ANAK_OPTIONS,
  KEK_OPTIONS,
  YA_TIDAK_OPTIONS,
  KONSUMSI_OPTIONS,
  evaluasiIndikatorSection2IbuHamil,
  evaluasiIndikatorSection3IbuHamil,
  evaluasiKesimpulanRujukanIbuHamil,
  type IdentitasData1xManualInput,
  type JarakAnakOption,
  type KekOption,
  type SesuaiKurvaOption,
  type YaTidakOption,
  type KonsumsiOption,
} from "@/lib/validations/k2-ibu-hamil";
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


// ─── Data 1x Manual — Aturan Pengisian Data Kehamilan Satu Kali ───────────────
//
// Berdasarkan K2_Ibu_Hamil.md §Identitas › Aturan Pengisian Data Kehamilan Satu Kali:
//
// - Kunjungan pertama (data1xManual === null):
//     Jarak Anak Sebelumnya, Hamil Anak ke, BB Sebelum Hamil, TB Sebelum Hamil
//     ditampilkan sebagai input aktif.
//     Kader mengisi secara manual.
//     Nilai disimpan di dalam payload_jawaban (JSONB) pada tabel hasil_skrining.
//
// - Kunjungan ke-2 dan seterusnya (data1xManual !== null):
//     Seluruh kolom input berubah menjadi teks biasa/read-only (terkunci).
//     Nilai berasal dari riwayat hasil_skrining kunjungan pertama.
//     Tidak dapat diubah oleh kader.
//
// - Data tetap disimpan secara permanen sebagai arsip riwayat medis.
// - Data tidak boleh dihapus oleh sistem.
//
// Interlock Hamil Anak ke ↔ Jarak Anak Sebelumnya (K2_Ibu_Hamil.md §Identitas › Field dan Tipe Input):
//
//   - Input Hamil Anak ke = 1:
//       → auto-set jarak ke "Kehamilan Pertama (Belum ada anak)"
//       → disable/lock field Jarak Anak Sebelumnya
//
//   - Input Hamil Anak ke dihapus atau diubah ke bukan 1:
//       → enable field Jarak Anak Sebelumnya
//       → reset/deselect pilihan Jarak yang sebelumnya dipilih
//
//   - Input Hamil Anak ke > 1:
//       → disable opsi "Kehamilan Pertama (Belum ada anak)" pada Dropdown
//       → opsi tersebut tidak boleh dipilih (tidak logis untuk > 1)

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

export interface FormIbuHamilProps {
  queueId?: string;
  category?: QueueCategory;
  // ── Auto-fill dari master_warga ──────────────────────────────────────────
  nama: string;
  nik: string;
  tanggalLahir: string;
  /**
   * Usia warga saat ini dari master_warga.
   * Wajib di-snapshot ke payload_jawaban saat Simpan agar nilai permanen.
   * (K2_Ibu_Hamil.md §Identitas – Usia)
   */
  usia: number;
  rtRw: string;

  /**
   * Nama pasangan dari master_warga.
   * Jika null atau kosong, kader dapat melengkapi melalui Textbox.
   * Field opsional; form tetap dapat disimpan meskipun kosong.
   * (K2_Ibu_Hamil.md §Identitas – Nama Pasangan)
   */
  namaPasangan?: string | null;

  /**
   * No. HP dari master_warga.
   * Jika null atau kosong, kader dapat melengkapi melalui Textbox.
   * Validasi regex ^[0-9]+$; maksimal 15 digit; opsional/nullable.
   * (K2_Ibu_Hamil.md §Identitas – No. HP)
   */
  noHp?: string | null;

  // ── Data 1x Manual ───────────────────────────────────────────────────────
  /**
   * Data Kehamilan 1x Manual dari kunjungan pertama.
   * null  = belum pernah diisi; kader mengisi pada kunjungan ini (kunjungan pertama).
   * non-null = sudah diisi; seluruh field terkunci (read-only).
   * (K2_Ibu_Hamil.md §Identitas › Aturan Pengisian Data Kehamilan Satu Kali)
   */
  data1xManual: IdentitasData1xManualInput | null;

  // ── Section 1 props ──────────────────────────────────────────────────────
  /**
   * Apakah ini kunjungan pertama.
   * true  = usia kehamilan diisi manual.
   * false = usia kehamilan dihitung otomatis oleh sistem (read-only/computed).
   * (K2_Ibu_Hamil.md §Section 1 – Usia Kehamilan)
   */
  isKunjunganPertama: boolean;

  /**
   * Usia kehamilan awal (dalam minggu) dari siklus_reproduksi aktif.
   * Diinput manual saat skrining pertama.
   * (K2_Ibu_Hamil.md §Section 1 – Usia Kehamilan)
   */
  usiaKehamilanAwal?: number | null;

  /**
   * Tanggal kunjungan pertama dari siklus_reproduksi aktif.
   * Digunakan sebagai dasar kalkulasi otomatis penambahan usia kehamilan.
   * (K2_Ibu_Hamil.md §Section 1 – Usia Kehamilan)
   */
  tanggalKunjunganPertama?: string | null;

  /**
   * Nilai usia kehamilan yang telah dihitung sistem (kunjungan ke-2+).
   * Digunakan untuk menampilkan nilai computed secara read-only.
   * Null pada kunjungan pertama (diisi manual).
   * (K2_Ibu_Hamil.md §Section 1 – Usia Kehamilan)
   */
  usiaKehamilanKalkulasi?: number | null;

  /**
   * Status pembekuan kalkulasi otomatis (freeze).
   * bernilai true apabila status medis warga diubah oleh Kader dari
   * "Ibu Hamil" menjadi "Ibu Nifas" atau status medis warga dihapus.
   * (K2_Ibu_Hamil.md §Section 1 – Usia Kehamilan)
   */
  isKalkulasiFrozen?: boolean;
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
 * Format string tanggal ISO (YYYY-MM-DD atau ISO timestamp) ke format display Indonesia (DD/MM/YYYY).
 */
function formatTanggalDisplay(isoDate?: string | null): string {
  if (!isoDate) return "";
  const dateOnly = isoDate.slice(0, 10);
  const [year, month, day] = dateOnly.split("-");
  return year && month && day ? `${day}/${month}/${year}` : isoDate;
}

/**
 * Menampilkan nilai Data 1x Manual dalam kondisi terkunci (read-only).
 * Digunakan pada kunjungan ke-2 dan seterusnya.
 * (K2_Ibu_Hamil.md §Identitas › Aturan Pengisian Data Kehamilan Satu Kali — Kunjungan Ke-2 dst.)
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
  const displayValue = value !== null && value !== undefined ? String(value) : "—";

  useEffect(() => {
    if (!showTooltip) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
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
 * Form K2 Ibu Hamil — Section Identitas.
 *
 * Mengimplementasikan seluruh ketentuan K2_Ibu_Hamil.md §Identitas:
 *
 * 1. Auto-fill field dari master_warga (read-only):
 *    Nama, NIK, Tanggal Lahir, Usia (snapshot), RT/RW.
 *
 * 2. Auto-fill field yang dapat dilengkapi manual:
 *    Nama Pasangan (opsional), No. HP (opsional, regex numerik, maks 15 digit).
 *
 * 3. Data Kehamilan 1x Manual (hanya kunjungan pertama, read-only setelahnya):
 *    Jarak Anak Sebelumnya (Dropdown), Hamil Anak ke (Number Input),
 *    BB Sebelum Hamil (Number Input, suffix kg), TB Sebelum Hamil (Number Input, suffix cm).
 *
 * 4. Interlock Hamil Anak ke ↔ Jarak Anak Sebelumnya sesuai ketentuan dokumen.
 */
export function FormIbuHamil({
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
  isKunjunganPertama,
  usiaKehamilanAwal,
  tanggalKunjunganPertama,
  usiaKehamilanKalkulasi,
  isKalkulasiFrozen = false,
  draftAnswers,
  onPayloadChange,
  onEditStateChange,
  onRiwayatDataAwalSaved,
  onRequirePetugas,
}: Readonly<FormIbuHamilProps>) {
  // State lokal data awal kehamilan agar UI langsung terbarui setelah koreksi disimpan
  const [savedData1x, setSavedData1x] = useState<IdentitasData1xManualInput | null>(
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
      onEditStateChange?.("K2_IBU_HAMIL_DATA_AWAL", false);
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
  // (K2_Ibu_Hamil.md §Identitas – Nama Pasangan)
  const [namaPasanganDraft, setNamaPasanganDraft] = useState<string>(
    () => (typeof draftAnswers?.nama_pasangan === "string" ? draftAnswers.nama_pasangan : namaPasanganProp ?? "")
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
  // (K2_Ibu_Hamil.md §Identitas – No. HP)
  const [noHpDraft, setNoHpDraft] = useState<string>(
    () => (typeof draftAnswers?.no_hp === "string" ? draftAnswers.no_hp : noHpProp ?? "")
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

  // ─── State: Data 1x Manual (kunjungan pertama saja) ──────────────────────
  //
  // Hamil Anak ke — Number Input; bilangan bulat positif > 0.
  // Mengontrol field Jarak Anak Sebelumnya secara interlock.
  // (K2_Ibu_Hamil.md §Identitas › Field dan Tipe Input)
  const [hamilAnakKeDraft, setHamilAnakKeDraft] = useState<string>(
    () => (draftAnswers?.hamil_anak_ke != null ? String(draftAnswers.hamil_anak_ke) : "")
  );

  // Jarak Anak Sebelumnya — Dropdown; single-select.
  // Nilai dikendalikan oleh interlock dengan Hamil Anak ke.
  const [jarakAnakPilihan, setJarakAnakPilihan] =
    useState<JarakAnakOption | null>(
      () => (draftAnswers?.jarak_anak_sebelumnya as JarakAnakOption) ?? null
    );

  // Apakah field Jarak Anak Sebelumnya dikunci karena interlock Hamil Anak ke = 1.
  const [isJarakAnakLocked, setIsJarakAnakLocked] = useState<boolean>(
    () => draftAnswers?.hamil_anak_ke === 1 || draftAnswers?.hamil_anak_ke === "1"
  );

  // BB Sebelum Hamil — Number Input, suffix "kg".
  const [bbSebelumHamil, setBbSebelumHamil] = useState<string>(
    () => (draftAnswers?.bb_sebelum_hamil != null ? String(draftAnswers.bb_sebelum_hamil) : "")
  );

  // TB Sebelum Hamil — Number Input, suffix "cm".
  const [tbSebelumHamil, setTbSebelumHamil] = useState<string>(
    () => (draftAnswers?.tb_sebelum_hamil != null ? String(draftAnswers.tb_sebelum_hamil) : "")
  );

  function syncDraftFromSavedData1x(source: IdentitasData1xManualInput | null) {
    const hamilKe = source?.hamil_anak_ke ?? null;
    setHamilAnakKeDraft(hamilKe !== null ? String(hamilKe) : "");
    if (hamilKe === 1) {
      setJarakAnakPilihan("Kehamilan Pertama (Belum ada anak)");
      setIsJarakAnakLocked(true);
    } else {
      setJarakAnakPilihan((source?.jarak_anak_sebelumnya ?? null) as JarakAnakOption | null);
      setIsJarakAnakLocked(false);
    }
    setBbSebelumHamil(
      source?.bb_sebelum_hamil != null ? String(source.bb_sebelum_hamil) : "",
    );
    setTbSebelumHamil(
      source?.tb_sebelum_hamil != null ? String(source.tb_sebelum_hamil) : "",
    );
  }

  function handleStartEditDataAwal() {
    syncDraftFromSavedData1x(savedData1x);
    setDataAwalFeedback(null);
    setIsEditingDataAwal(true);
    onEditStateChange?.("K2_IBU_HAMIL_DATA_AWAL", true);
  }

  function handleCancelEditDataAwal() {
    syncDraftFromSavedData1x(savedData1x);
    setDataAwalFeedback(null);
    setIsEditingDataAwal(false);
    onEditStateChange?.("K2_IBU_HAMIL_DATA_AWAL", false);
  }

  async function handleSaveDataAwal() {
    if (!queueId || !category || isSavingDataAwal) return;
    setDataAwalFeedback(null);

    const parsedHamilAnakKe = hamilAnakKeDraft.trim()
      ? Number(hamilAnakKeDraft.trim())
      : null;
    const parsedBb = bbSebelumHamil.trim()
      ? Number(bbSebelumHamil.trim().replace(",", "."))
      : null;
    const parsedTb = tbSebelumHamil.trim()
      ? Number(tbSebelumHamil.trim().replace(",", "."))
      : null;
    const effectiveJarak: JarakAnakOption | null =
      parsedHamilAnakKe === 1
        ? "Kehamilan Pertama (Belum ada anak)"
        : jarakAnakPilihan;

    if (
      parsedHamilAnakKe !== null &&
      (!Number.isInteger(parsedHamilAnakKe) || parsedHamilAnakKe < 1 || parsedHamilAnakKe > 30)
    ) {
      setDataAwalFeedback({
        type: "error",
        message: "Hamil Anak ke harus berupa bilangan bulat antara 1 sampai 30.",
      });
      return;
    }
    if (
      parsedHamilAnakKe === 1 &&
      effectiveJarak !== "Kehamilan Pertama (Belum ada anak)"
    ) {
      setDataAwalFeedback({
        type: "error",
        message:
          'Untuk Hamil Anak ke = 1, Jarak Anak Sebelumnya wajib "Kehamilan Pertama (Belum ada anak)".',
      });
      return;
    }
    if (
      parsedHamilAnakKe !== null &&
      parsedHamilAnakKe > 1 &&
      effectiveJarak === "Kehamilan Pertama (Belum ada anak)"
    ) {
      setDataAwalFeedback({
        type: "error",
        message:
          'Untuk Hamil Anak ke lebih dari 1, opsi "Kehamilan Pertama (Belum ada anak)" tidak dapat dipilih.',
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
    if (
      effectiveJarak === null &&
      parsedHamilAnakKe === null &&
      parsedBb === null &&
      parsedTb === null
    ) {
      setDataAwalFeedback({
        type: "error",
        message: "Isi minimal satu data awal kehamilan sebelum menyimpan.",
      });
      return;
    }

    setIsSavingDataAwal(true);
    const result = await saveRiwayatDataAwalClient(queueId, {
      category: "KLUSTER_2",
      blok: "K2_IBU_HAMIL_DATA_AWAL",
      data: {
        jarak_anak_sebelumnya: effectiveJarak,
        hamil_anak_ke: parsedHamilAnakKe,
        bb_sebelum_hamil: parsedBb,
        tb_sebelum_hamil: parsedTb,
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

    if (result.payload.blok === "K2_IBU_HAMIL_DATA_AWAL") {
      setSavedData1x({
        jarak_anak_sebelumnya: result.payload.data.jarak_anak_sebelumnya ?? undefined,
        hamil_anak_ke: result.payload.data.hamil_anak_ke ?? undefined,
        bb_sebelum_hamil: result.payload.data.bb_sebelum_hamil ?? undefined,
        tb_sebelum_hamil: result.payload.data.tb_sebelum_hamil ?? undefined,
      });
      onRiwayatDataAwalSaved?.(result.payload);
    }

    setIsEditingDataAwal(false);
    onEditStateChange?.("K2_IBU_HAMIL_DATA_AWAL", false);
    setDataAwalFeedback({
      type: "success",
      message: isPersistedData1x
        ? "Koreksi data awal kehamilan berhasil disimpan."
        : "Data awal kehamilan berhasil disimpan.",
    });
  }

  /**
   * Handler perubahan field Hamil Anak ke.
   *
   * Interlock logic (K2_Ibu_Hamil.md §Identitas › Field dan Tipe Input):
   *   - Input = 1:
   *       → auto-set jarak ke "Kehamilan Pertama (Belum ada anak)"
   *       → lock field Jarak Anak Sebelumnya
   *   - Input dihapus atau diubah ke bukan 1:
   *       → enable field Jarak Anak Sebelumnya
   *       → reset/deselect pilihan Jarak (memungkinkan koreksi typo)
   *   - Input > 1:
   *       → enable field Jarak Anak Sebelumnya
   *       → disable opsi "Kehamilan Pertama (Belum ada anak)" (tidak logis)
   *       → reset pilihan jika sebelumnya terpilih "Kehamilan Pertama"
   */
  function handleHamilAnakKeChange(val: string) {
    setHamilAnakKeDraft(val);
    const parsed = parseInt(val, 10);

    if (isNaN(parsed) || val === "") {
      // Input dihapus: enable Jarak, reset pilihan.
      setIsJarakAnakLocked(false);
      setJarakAnakPilihan(null);
    } else if (parsed === 1) {
      // Input = 1: auto-set + lock Jarak.
      setJarakAnakPilihan("Kehamilan Pertama (Belum ada anak)");
      setIsJarakAnakLocked(true);
    } else {
      // Input > 1 (atau invalid value): enable Jarak, reset pilihan ke null
      // jika sebelumnya terpilih "Kehamilan Pertama (Belum ada anak)" karena
      // opsi tersebut tidak logis untuk Hamil Anak ke > 1.
      setIsJarakAnakLocked(false);
      setJarakAnakPilihan((prev) =>
        prev === "Kehamilan Pertama (Belum ada anak)" ? null : prev,
      );
    }
  }

  /**
   * Handler pemilihan opsi Jarak Anak Sebelumnya dari Dropdown.
   * Opsi "Kehamilan Pertama (Belum ada anak)" tidak boleh dipilih
   * apabila Hamil Anak ke > 1.
   * (K2_Ibu_Hamil.md §Identitas › Field dan Tipe Input)
   */
  function handleJarakAnakChange(option: JarakAnakOption) {
    const hamilAnakKe = parseInt(hamilAnakKeDraft, 10);
    const isKehamilanPertama = option === "Kehamilan Pertama (Belum ada anak)";
    const isHamilLebihDariSatu = !isNaN(hamilAnakKe) && hamilAnakKe > 1;

    // Jangan izinkan pilihan "Kehamilan Pertama" jika Hamil Anak ke > 1.
    if (isKehamilanPertama && isHamilLebihDariSatu) return;

    setJarakAnakPilihan(option);
  }

  // Nilai Hamil Anak ke yang diparsed untuk keperluan logika display.
  const hamilAnakKeParsed = parseInt(hamilAnakKeDraft, 10);
  const isHamilLebihDariSatu =
    !isNaN(hamilAnakKeParsed) && hamilAnakKeParsed > 1;

  // ─── State: Section 1 ──────────────────────────────────────────────────────────
  //
  // 1. Waktu ke Posyandu — Date picker; default hari ini; max hari ini.
  //    Format: tanggal/bulan/tahun (dd/mm/yyyy).
  //    (K2_Ibu_Hamil.md §Section 1 — Waktu ke Posyandu)
  const todayIso = getTodayJakartaDateString();
  const [waktuKePosyandu, setWaktuKePosyandu] = useState<string>(
    () => (draftAnswers?.waktu_ke_posyandu as string) || todayIso,
  );
  const [waktuKePosyanduError, setWaktuKePosyanduError] = useState<string>("");

  function handleWaktuKePosyanduChange(val: string) {
    setWaktuKePosyandu(val);
    if (val > todayIso) {
      setWaktuKePosyanduError(
        "Tanggal maksimum yang diperbolehkan adalah tanggal hari ini. Pengisian tanggal di masa depan dilarang.",
      );
    } else {
      setWaktuKePosyanduError("");
    }
  }

  // 2. Usia Kehamilan — manual input (kunjungan pertama saja).
  //    Kunjungan berikutnya: nilai dari kalkulasi sistem (read-only/computed).
  //    Formula: selisih antara waktu_ke_posyandu dan tanggal_kunjungan_pertama (dalam minggu)
  //    dijumlahkan dengan usia_kehamilan_awal dari tabel siklus_reproduksi.
  //    Freeze seketika apabila status medis diubah ke Ibu Nifas atau dihapus.
  //    (K2_Ibu_Hamil.md §Section 1 — Usia Kehamilan)
  const [usiaKehamilanManual, setUsiaKehamilanManual] = useState<string>(
    () => (draftAnswers?.usia_kehamilan != null ? String(draftAnswers.usia_kehamilan) : ""),
  );

  const computedUsiaKehamilan = useMemo(() => {
    if (isKunjunganPertama) return null;
    if (isKalkulasiFrozen) {
      // Freeze: tidak melakukan kalkulasi otomatis baru
      return usiaKehamilanKalkulasi ?? null;
    }
    if (!tanggalKunjunganPertama || usiaKehamilanAwal == null) {
      return usiaKehamilanKalkulasi ?? null;
    }
    const tglPertama = new Date(tanggalKunjunganPertama);
    const tglPosyandu = new Date(waktuKePosyandu);
    if (isNaN(tglPertama.getTime()) || isNaN(tglPosyandu.getTime())) {
      return usiaKehamilanKalkulasi ?? null;
    }
    return hitungUsiaKehamilanSaatIni(usiaKehamilanAwal, tglPertama, tglPosyandu);
  }, [
    isKunjunganPertama,
    isKalkulasiFrozen,
    tanggalKunjunganPertama,
    usiaKehamilanAwal,
    waktuKePosyandu,
    usiaKehamilanKalkulasi,
  ]);

  // ─── State: Section 2 ──────────────────────────────────────────────────────────
  //
  // 1. Berat Badan — Number Input, suffix "kg".
  const [beratBadan, setBeratBadan] = useState<string>(
    () => (draftAnswers?.berat_badan != null ? String(draftAnswers.berat_badan) : ""),
  );

  // 2. Sesuai Kurva Buku KIA — evaluasi Berat Badan.
  //    Choice Chips single-select: Ya | Tidak.
  const [sesuaiKurvaBb, setSesuaiKurvaBb] = useState<SesuaiKurvaOption | null>(
    () => (draftAnswers?.sesuai_kurva_bb as SesuaiKurvaOption) || null,
  );

  // 3. LiLA — Number Input, suffix "cm".
  //    Mengontrol auto-seleksi KEK.
  const [lila, setLila] = useState<string>(
    () => (draftAnswers?.lila != null ? String(draftAnswers.lila) : ""),
  );

  // 4. KEK — Choice Chips single-select; auto-select dari LiLA; manual override via AutoFillField.
  //    kekOverride: nilai dipilih manual (sudah di-override); tidak ikut auto.
  //    (K2_Ibu_Hamil.md §Section 2 — No. 4; 04.md §16, §17)
  const draftKek = (draftAnswers?.kek as KekOption) || null;
  const [kekOverride, setKekOverride] = useState<KekOption | null>(() => draftKek);
  const [isKekOverrideActive, setIsKekOverrideActive] = useState<boolean>(() => {
    if (!draftKek) return false;
    const l = draftAnswers?.lila != null ? parseFloat(String(draftAnswers.lila)) : NaN;
    const expected = !isNaN(l) ? (l < 23.5 ? "< 23.5 cm" : "≥ 23.5 cm") : null;
    return expected !== draftKek;
  });

  // Nilai KEK auto:
  //   - LiLA < 23.5 cm → "< 23.5 cm (Merah)"
  //   - LiLA ≥ 23.5 cm → "≥ 23.5 cm (Hijau)"
  //   - LiLA kosong/tidak valid → null (tidak ada yang terpilih)
  const lilaNum = parseFloat(lila);
  const kekAutoValue: KekOption | null =
    lila !== "" && !isNaN(lilaNum)
      ? lilaNum < 23.5
        ? "< 23.5 cm"
        : "≥ 23.5 cm"
      : null;

  const kekEffective: KekOption | null = isKekOverrideActive ? kekOverride : kekAutoValue;

  // 5. Sistole & Diastole — Number Input, suffix "mmHg".
  const [sistole, setSistole] = useState<string>(
    () => (draftAnswers?.sistole != null ? String(draftAnswers.sistole) : ""),
  );
  const [diastole, setDiastole] = useState<string>(
    () => (draftAnswers?.diastole != null ? String(draftAnswers.diastole) : ""),
  );

  // 6. Sesuai Kurva Buku KIA — evaluasi Sistole/Diastole.
  //    Choice Chips single-select: Ya | Tidak.
  const [sesuaiKurvaSistoleDiastole, setSesuaiKurvaSistoleDiastole] =
    useState<SesuaiKurvaOption | null>(
      () => (draftAnswers?.sesuai_kurva_sistole_diastole as SesuaiKurvaOption) || null,
    );

  // ─── Indikator Rujukan Otomatis Section 2 ─────────────────────────────────────
  //
  // Multi-parameter: Merah jika SALAH SATU kondisi berikut terpenuhi:
  //   - sesuai_kurva_bb === "Tidak"
  //   - sesuai_kurva_sistole_diastole === "Tidak"
  //   - kekEffective === "< 23.5 cm"
  // Hijau Daun Segar jika seluruh kondisi pemicu bernilai false.
  // (K2_Ibu_Hamil.md §Section 2 — Indikator rujukan otomatis)
  const isWajibRujukSection2 = evaluasiIndikatorSection2IbuHamil({
    sesuai_kurva_bb: sesuaiKurvaBb,
    sesuai_kurva_sistole_diastole: sesuaiKurvaSistoleDiastole,
    kek: kekEffective,
  });

  // ─── Handler LiLA ─────────────────────────────────────────────────────────────
  //
  // Reset dan Re-triggering (04.md §17.2 & K2_Ibu_Hamil.md §Section 2 No. 4):
  // Mengubah angka pada LiLA membatalkan status override pada KEK, mengunci kembali,
  // dan menghitung ulang nilai KEK berdasarkan angka LiLA yang baru.
  // Jika LiLA dihapus atau kosong, KEK kembali ke kondisi tidak ada yang terpilih (null).
  function handleLilaChange(val: string) {
    setLila(val);
    setIsKekOverrideActive(false);
    setKekOverride(null);
  }

  // ─── State: Section 3 ──────────────────────────────────────────────────────────
  //
  // 1. Batuk terus menerus — Choice Chips: Ya | Tidak
  const [batukTerusMenerus, setBatukTerusMenerus] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.batuk_terus_menerus as YaTidakOption) || null,
    );

  // 2. Demam lebih dari ≥2 minggu — Choice Chips: Ya | Tidak
  const [demamLebih2Minggu, setDemamLebih2Minggu] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.demam_lebih_2_minggu as YaTidakOption) || null,
    );

  // 3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut — Choice Chips: Ya | Tidak
  const [bbTidakNaikTurun2Bulan, setBbTidakNaikTurun2Bulan] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.bb_tidak_naik_turun_2_bulan as YaTidakOption) || null,
    );

  // 4. Kontak erat dengan Pasien TBC — Choice Chips: Ya | Tidak
  const [kontakEratTbc, setKontakEratTbc] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.kontak_erat_tbc as YaTidakOption) || null,
    );

  // ─── Indikator Rujukan Otomatis Section 3 ─────────────────────────────────────
  //
  // Merah ("Wajib Rujuk!") jika kriteria terpenuhi (≥ 2 gejala bernilai "Ya").
  // Hijau Daun Segar ("Tidak Wajib Rujuk") jika kriteria tidak terpenuhi (< 2 gejala "Ya").
  // (K2_Ibu_Hamil.md §Section 3 — Indikator rujukan otomatis)
  const isWajibRujukSection3 = evaluasiIndikatorSection3IbuHamil({
    batuk_terus_menerus: batukTerusMenerus,
    demam_lebih_2_minggu: demamLebih2Minggu,
    bb_tidak_naik_turun_2_bulan: bbTidakNaikTurun2Bulan,
    kontak_erat_tbc: kontakEratTbc,
  });

  // ─── State: Section 4 ──────────────────────────────────────────────────────────
  //
  // 1. Ibu Hamil mendapatkan TTD? — Choice Chips: Ya | Tidak
  //    Jika Ya: Number Input "Tuliskan jumlah tablet TTD"
  const [ibuHamilMendapatkanTtd, setIbuHamilMendapatkanTtd] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.ibu_hamil_mendapatkan_ttd as YaTidakOption) || null,
    );
  const [jumlahTabletTtd, setJumlahTabletTtd] = useState<string>(
    () => (draftAnswers?.jumlah_tablet_ttd != null ? String(draftAnswers.jumlah_tablet_ttd) : ""),
  );

  // 2. Ibu Hamil konsumsi TTD? — Choice Chips: Setiap Hari | Tidak
  //    Jika mendapatkan TTD "Tidak": otomatis dikunci/disable, icon gembok, tooltip, nilai di-deselect.
  const [ibuHamilKonsumsiTtd, setIbuHamilKonsumsiTtd] =
    useState<KonsumsiOption | null>(
      () => (draftAnswers?.ibu_hamil_konsumsi_ttd as KonsumsiOption) || null,
    );
  const [showTooltipTtd, setShowTooltipTtd] = useState<boolean>(false);

  // 3. Ibu Hamil mendapatkan PMT Bumil KEK? — Choice Chips: Ya | Tidak
  //    Jika Ya: Text Area "Tuliskan Komposisi dan Jumlah Porsi"
  const [ibuHamilMendapatkanPmt, setIbuHamilMendapatkanPmt] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.ibu_hamil_mendapatkan_pmt as YaTidakOption) || null,
    );
  const [komposisiJumlahPorsiPmt, setKomposisiJumlahPorsiPmt] =
    useState<string>(
      () => (draftAnswers?.komposisi_jumlah_porsi_pmt as string) || "",
    );

  // 4. Ibu Hamil konsumsi PMT Bumil KEK? — Choice Chips: Setiap Hari | Tidak
  //    Jika mendapatkan PMT "Tidak": otomatis dikunci/disable, icon gembok, tooltip, nilai di-deselect.
  const [ibuHamilKonsumsiPmt, setIbuHamilKonsumsiPmt] =
    useState<KonsumsiOption | null>(
      () => (draftAnswers?.ibu_hamil_konsumsi_pmt as KonsumsiOption) || null,
    );
  const [showTooltipPmt, setShowTooltipPmt] = useState<boolean>(false);

  const isKonsumsiTtdLocked = ibuHamilMendapatkanTtd === "Tidak";
  const isKonsumsiPmtLocked = ibuHamilMendapatkanPmt === "Tidak";

  function handleMendapatkanTtdChange(val: YaTidakOption) {
    if (ibuHamilMendapatkanTtd === val) {
      setIbuHamilMendapatkanTtd(null);
      setIbuHamilKonsumsiTtd(null);
      setJumlahTabletTtd("");
    } else {
      setIbuHamilMendapatkanTtd(val);
      if (val === "Tidak") {
        setIbuHamilKonsumsiTtd(null);
        setJumlahTabletTtd("");
      }
    }
  }

  function handleMendapatkanPmtChange(val: YaTidakOption) {
    if (ibuHamilMendapatkanPmt === val) {
      setIbuHamilMendapatkanPmt(null);
      setIbuHamilKonsumsiPmt(null);
      setKomposisiJumlahPorsiPmt("");
    } else {
      setIbuHamilMendapatkanPmt(val);
      if (val === "Tidak") {
        setIbuHamilKonsumsiPmt(null);
        setKomposisiJumlahPorsiPmt("");
      }
    }
  }

  // ─── State: Section 5 ──────────────────────────────────────────────────────────
  //
  // 1. Mengikuti Kelas Ibu? — Choice Chips horizontal, single-select: Ya | Tidak
  //    Helper text: “Jika Tidak mengikuti kelas ibu hamil, berikan edukasi”
  //    (K2_Ibu_Hamil.md §Section 5)
  const [mengikutiKelasIbu, setMengikutiKelasIbu] =
    useState<YaTidakOption | null>(
      () => (draftAnswers?.mengikuti_kelas_ibu as YaTidakOption) || null,
    );

  // ─── State: Section 6 ──────────────────────────────────────────────────────────
  //
  // 1. Edukasi — Choice Chips: Ya | Tidak
  //    Jika "Ya" -> Text Area, helper text: “Tulis edukasi yang diberikan”
  //    Jika "Tidak" -> Text Area, helper text: “Tulis alasan mengapa tidak diberikan edukasi”
  //
  // 2. Rujuk — Choice Chips: Ya | Tidak
  //    Jika "Ya" -> Text Area, helper text: “Tulis rujukan yang diberikan”
  //    Jika "Tidak" -> Text Area, helper text: “Alasan/Keterangan (opsional)”
  //    (K2_Ibu_Hamil.md §Section 6)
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

  const usiaKehamilanEffective = isKunjunganPertama
    ? (usiaKehamilanManual ? parseInt(usiaKehamilanManual, 10) : null)
    : computedUsiaKehamilan;

  useEffect(() => {
    const answers: Record<string, unknown> = {
      usia,
      nama_pasangan: namaPasanganDraft || null,
      no_hp: noHpDraft || null,
      jarak_anak_sebelumnya: isData1xLocked ? savedData1x?.jarak_anak_sebelumnya : jarakAnakPilihan,
      hamil_anak_ke: isData1xLocked ? savedData1x?.hamil_anak_ke : (hamilAnakKeDraft ? parseInt(hamilAnakKeDraft, 10) : null),
      bb_sebelum_hamil: isData1xLocked ? savedData1x?.bb_sebelum_hamil : (bbSebelumHamil ? parseFloat(bbSebelumHamil.replace(",", ".")) : null),
      tb_sebelum_hamil: isData1xLocked ? savedData1x?.tb_sebelum_hamil : (tbSebelumHamil ? parseFloat(tbSebelumHamil.replace(",", ".")) : null),
      waktu_ke_posyandu: waktuKePosyandu,
      usia_kehamilan: usiaKehamilanEffective,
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
      ibu_hamil_mendapatkan_ttd: ibuHamilMendapatkanTtd,
      jumlah_tablet_ttd: ibuHamilMendapatkanTtd === "Ya" && jumlahTabletTtd ? parseInt(jumlahTabletTtd, 10) : null,
      ibu_hamil_konsumsi_ttd: ibuHamilMendapatkanTtd === "Tidak" ? null : ibuHamilKonsumsiTtd,
      ibu_hamil_mendapatkan_pmt: ibuHamilMendapatkanPmt,
      komposisi_jumlah_porsi_pmt: ibuHamilMendapatkanPmt === "Ya" ? (komposisiJumlahPorsiPmt || null) : null,
      ibu_hamil_konsumsi_pmt: ibuHamilMendapatkanPmt === "Tidak" ? null : ibuHamilKonsumsiPmt,
      mengikuti_kelas_ibu: mengikutiKelasIbu,
      edukasi: edukasi,
      keterangan_edukasi: keteranganEdukasi || null,
      rujuk: rujuk,
      keterangan_rujuk: keteranganRujuk || null,
    };

    const errors: string[] = [];
    if (!waktuKePosyandu) errors.push("Waktu ke Posyandu wajib diisi.");
    if (waktuKePosyanduError) errors.push(waktuKePosyanduError);
    if (noHpError) errors.push(noHpError);

    if (isKunjunganPertama && !usiaKehamilanManual) {
      errors.push("Usia kehamilan pada Section 1 wajib diisi.");
    }

    if (!isData1xLocked) {
      if (!hamilAnakKeDraft) errors.push("Hamil Anak ke wajib diisi.");
      if (!jarakAnakPilihan) errors.push("Jarak Anak Sebelumnya wajib dipilih.");
      if (!bbSebelumHamil) errors.push("BB Sebelum Hamil wajib diisi.");
      if (!tbSebelumHamil) errors.push("TB Sebelum Hamil wajib diisi.");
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

    if (!ibuHamilMendapatkanTtd) errors.push("Pertanyaan mendapatkan TTD wajib dipilih.");
    if (ibuHamilMendapatkanTtd === "Ya") {
      if (!jumlahTabletTtd) errors.push("Jumlah tablet TTD wajib diisi.");
      if (!ibuHamilKonsumsiTtd) errors.push("Pertanyaan konsumsi TTD wajib dipilih.");
    }

    if (!ibuHamilMendapatkanPmt) errors.push("Pertanyaan mendapatkan PMT wajib dipilih.");
    if (ibuHamilMendapatkanPmt === "Ya") {
      if (!komposisiJumlahPorsiPmt.trim()) errors.push("Komposisi dan jumlah porsi PMT wajib diisi.");
      if (!ibuHamilKonsumsiPmt) errors.push("Pertanyaan konsumsi PMT wajib dipilih.");
    }

    if (!mengikutiKelasIbu) errors.push("Pertanyaan mengikuti kelas ibu hamil wajib dipilih.");

    if (!edukasi) {
      errors.push("Pilihan edukasi pada Section 6 wajib dipilih.");
    } else if (!keteranganEdukasi.trim()) {
      errors.push("Keterangan edukasi pada Section 6 wajib diisi.");
    }

    if (!rujuk) {
      errors.push("Pilihan rujuk pada Section 6 wajib dipilih.");
    } else if (rujuk === "Ya" && !keteranganRujuk.trim()) {
      errors.push("Keterangan rujukan pada Section 6 wajib diisi jika memilih Ya.");
    }

    const { kesimpulanRujukan, indikatorTbcPositif } = evaluasiKesimpulanRujukanIbuHamil(answers);

    onPayloadChange?.({
      answers,
      kesimpulanRujukan,
      indikatorTbcPositif,
      isValid: errors.length === 0,
      errors,
    });
  }, [
    usia, namaPasanganDraft, noHpDraft, noHpError,
    isData1xLocked, savedData1x, jarakAnakPilihan, hamilAnakKeDraft, bbSebelumHamil, tbSebelumHamil,
    waktuKePosyandu, waktuKePosyanduError, isKunjunganPertama, usiaKehamilanManual, usiaKehamilanEffective,
    beratBadan, sesuaiKurvaBb, lila, kekEffective, sistole, diastole, sesuaiKurvaSistoleDiastole,
    batukTerusMenerus, demamLebih2Minggu, bbTidakNaikTurun2Bulan, kontakEratTbc,
    ibuHamilMendapatkanTtd, jumlahTabletTtd, ibuHamilKonsumsiTtd,
    ibuHamilMendapatkanPmt, komposisiJumlahPorsiPmt, ibuHamilKonsumsiPmt,
    mengikutiKelasIbu, edukasi, keteranganEdukasi, rujuk, keteranganRujuk,
    onPayloadChange,
  ]);

  return (
    <div className="space-y-8">
      <FormSection title="Identitas">
        {/* ================================================================
         * Auto-fill dari master_warga — read-only
         * (K2_Ibu_Hamil.md §Identitas)
         * ================================================================ */}

        {/* Identitas Dasar (Nama, NIK, Tanggal Lahir, Usia) */}
        <FormField>
          <div className="grid gap-3 md:grid-cols-2">
            {/* Nama — ditarik otomatis dari master_warga, read-only */}
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">Nama</span>
              <Input
                id="identitas-nama"
                type="text"
                readOnly
                aria-readonly="true"
                value={nama}
                className="bg-muted text-muted-foreground cursor-not-allowed"
              />
            </div>

            {/* NIK — ditarik otomatis dari master_warga, read-only */}
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">NIK</span>
              <Input
                id="identitas-nik"
                type="text"
                readOnly
                aria-readonly="true"
                value={nik}
                className="bg-muted text-muted-foreground cursor-not-allowed"
              />
            </div>

            {/* Tanggal Lahir — ditarik otomatis dari master_warga, read-only */}
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                Tanggal Lahir
              </span>
              <Input
                id="identitas-tanggal-lahir"
                type="text"
                readOnly
                aria-readonly="true"
                value={formatTanggalDisplay(tanggalLahir)}
                className="bg-muted text-muted-foreground cursor-not-allowed"
              />
            </div>

            {/*
             * Usia — ditarik otomatis dari master_warga, read-only di UI.
             *
             * SNAPSHOT: Nilai usia ini WAJIB disimpan sebagai data statis
             * (hardcoded value) di dalam payload_jawaban (JSONB) pada tabel
             * hasil_skrining saat tombol "Simpan" ditekan, agar usia yang
             * tercatat pada dokumen hasil skrining tetap permanen dan tidak
             * ter-update ketika usia warga bertambah di master_warga.
             * (K2_Ibu_Hamil.md §Identitas – Usia)
             */}
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">Usia</span>
              <Input
                id="identitas-usia"
                type="text"
                readOnly
                aria-readonly="true"
                value={`${usia} tahun`}
                className="bg-muted text-muted-foreground cursor-not-allowed"
              />
              {/* Hidden input untuk menyertakan usia dalam submission form */}
              <input type="hidden" name="usia_snapshot" value={usia} />
            </div>
          </div>
        </FormField>

        {/*
         * Nama Pasangan & No. HP
         * (K2_Ibu_Hamil.md §Identitas – Nama Pasangan & No. HP)
         */}
        <FormField>
          <div className="grid gap-3 md:grid-cols-2">
            {/*
             * Nama Pasangan — ditarik otomatis dari master_warga.
             * Jika nama_pasangan kosong, kader dapat melengkapi melalui Textbox.
             * Field opsional; form tetap dapat disimpan meskipun kosong.
             * (K2_Ibu_Hamil.md §Identitas – Nama Pasangan)
             */}
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                Nama Pasangan
              </span>
              <Input
                id="identitas-nama-pasangan"
                type="text"
                readOnly={!isNamaPasanganEditable}
                aria-readonly={!isNamaPasanganEditable}
                value={namaPasanganDraft}
                onChange={
                  isNamaPasanganEditable
                    ? (e) => setNamaPasanganDraft(e.target.value)
                    : undefined
                }
                className={
                  !isNamaPasanganEditable
                    ? "bg-muted text-muted-foreground cursor-not-allowed"
                    : ""
                }
                placeholder={
                  isNamaPasanganEditable ? "Opsional" : ""
                }
              />
            </div>

            {/*
             * No. HP — ditarik otomatis dari master_warga.
             * Jika no_hp kosong, kader dapat melengkapi melalui Textbox.
             * Validasi regex: ^[0-9]+$; maksimal 15 digit; opsional/nullable.
             * Input type="text" untuk mencegah hilangnya angka nol di depan.
             * (K2_Ibu_Hamil.md §Identitas – No. HP)
             */}
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">No. HP</span>
              <Input
                id="identitas-no-hp"
                type="text"
                inputMode="numeric"
                readOnly={!isNoHpEditable}
                aria-readonly={!isNoHpEditable}
                value={noHpDraft}
                onChange={
                  isNoHpEditable ? (e) => handleNoHpChange(e.target.value) : undefined
                }
                maxLength={15}
                className={
                  !isNoHpEditable
                    ? "bg-muted text-muted-foreground cursor-not-allowed"
                    : noHpError
                      ? "border-destructive"
                      : ""
                }
                placeholder={
                  isNoHpEditable ? "Opsional" : ""
                }
              />
              {noHpError && (
                <p className="text-xs text-destructive">{noHpError}</p>
              )}
            </div>
          </div>
        </FormField>

        {/* RT/RW — ditarik otomatis dari master_warga, read-only */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">RT/RW</span>
            <Input
              id="identitas-rt-rw"
              type="text"
              readOnly
              aria-readonly="true"
              value={rtRw}
              className="bg-muted text-muted-foreground cursor-not-allowed"
            />
          </div>
        </FormField>

        {/* ================================================================
         * Aturan Pengisian Data Kehamilan Satu Kali
         * (K2_Ibu_Hamil.md §Identitas › Aturan Pengisian Data Kehamilan Satu Kali)
         * ================================================================ */}

        {isData1xLocked ? (
          // ── Kunjungan ke-2+: Tampilkan sebagai teks biasa/read-only ──────
          // Seluruh kolom input berubah menjadi teks biasa/read-only dan terkunci.
          // (K2_Ibu_Hamil.md §Identitas › Aturan … — Mulai Kunjungan Ke-2 dst.)
          <>
            <FormField>
              <LockedReadOnlyField
                label="Jarak Anak Sebelumnya dengan Kehamilan Saat Ini"
                value={savedData1x?.jarak_anak_sebelumnya}
              />
            </FormField>

            <FormField>
              <LockedReadOnlyField
                label="Hamil Anak ke"
                value={savedData1x?.hamil_anak_ke}
              />
            </FormField>

            <FormField>
              <LockedReadOnlyField
                label="Berat Badan Sebelum Hamil"
                value={savedData1x?.bb_sebelum_hamil}
                suffix="kg"
              />
            </FormField>

            <FormField>
              <div className="grid gap-2.5">
                <LockedReadOnlyField
                  label="Tinggi Badan Sebelum Hamil"
                  value={savedData1x?.tb_sebelum_hamil}
                  suffix="cm"
                />
                {queueId && category ? (
                  <RiwayatDataAwalControls
                    idPrefix="ibu-hamil-data-awal"
                    isPersisted={isPersistedData1x}
                    isEditing={isEditingDataAwal}
                    isSaving={isSavingDataAwal}
                    requireConfirmation
                    editLabel="Edit Data Awal"
                    saveLabel="Simpan Data Awal"
                    confirmTitle="Koreksi Data Awal Kehamilan?"
                    confirmDescription="Perubahan ini akan memperbarui data awal kehamilan (jarak anak sebelumnya, hamil anak ke, BB dan TB sebelum hamil) sebagai acuan kunjungan berikutnya. Data usia kehamilan awal dan arsip kunjungan sebelumnya tidak akan berubah."
                    feedback={dataAwalFeedback}
                    onEdit={handleStartEditDataAwal}
                    onCancel={handleCancelEditDataAwal}
                    onSave={handleSaveDataAwal}
                  />
                ) : null}
              </div>
            </FormField>
          </>
        ) : (
          // ── Kunjungan Pertama: Input aktif ───────────────────────────────
          <>
            {/*
             * Hamil Anak ke — Number Input; bilangan bulat positif > 0.
             *
             * Interlock: mengontrol field Jarak Anak Sebelumnya.
             * (K2_Ibu_Hamil.md §Identitas › Field dan Tipe Input)
             */}
            <FormField>
              <label className="grid gap-1.5 text-sm font-medium text-foreground">
                Hamil Anak ke
                <Input
                  id="hamil-anak-ke"
                  type="number"
                  min={1}
                  step={1}
                  value={hamilAnakKeDraft}
                  onChange={(e) => handleHamilAnakKeChange(e.target.value)}
                  placeholder="Contoh: 1"
                />
              </label>
            </FormField>

            {/*
             * Jarak Anak Sebelumnya dengan Kehamilan Saat Ini — Dropdown.
             *
             * Interlock dengan Hamil Anak ke:
             *   - Hamil Anak ke = 1: auto-set + locked ke "Kehamilan Pertama"
             *   - Hamil Anak ke dihapus/diubah: enabled + reset pilihan
             *   - Hamil Anak ke > 1: enabled, tapi opsi "Kehamilan Pertama" disabled
             * (K2_Ibu_Hamil.md §Identitas › Field dan Tipe Input)
             */}
            <FormField>
              <div className="grid gap-1.5">
                <span className="text-sm font-medium text-foreground">
                  Jarak Anak Sebelumnya dengan Kehamilan Saat Ini
                </span>

                {isJarakAnakLocked ? (
                  // Terkunci karena Hamil Anak ke = 1 → tampilkan read-only
                  <div className="grid gap-1.5">
                    <Input
                      id="jarak-anak-sebelumnya-locked"
                      type="text"
                      readOnly
                      aria-readonly="true"
                      value={jarakAnakPilihan ?? ""}
                      className="bg-muted text-muted-foreground cursor-not-allowed"
                    />
                    <p className="text-xs text-muted-foreground">
                      Terisi otomatis karena Hamil Anak ke = 1.
                    </p>
                  </div>
                ) : (
                  // Dropdown aktif; "Kehamilan Pertama" disabled jika Hamil Anak ke > 1
                  <select
                    id="jarak-anak-sebelumnya"
                    value={jarakAnakPilihan ?? ""}
                    onChange={(e) => {
                      const val = e.target.value as JarakAnakOption;
                      if (val) handleJarakAnakChange(val);
                      else setJarakAnakPilihan(null);
                    }}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="">— Pilih —</option>
                    {JARAK_ANAK_OPTIONS.map((option) => {
                      const isDisabled =
                        option === "Kehamilan Pertama (Belum ada anak)" &&
                        isHamilLebihDariSatu;
                      return (
                        <option
                          key={option}
                          value={option}
                          disabled={isDisabled}
                        >
                          {option}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>
            </FormField>

            {/*
             * Berat Badan Sebelum Hamil — Number Input, suffix "kg".
             * (K2_Ibu_Hamil.md §Identitas › Field dan Tipe Input)
             */}
            <FormField>
              <label className="grid gap-1.5 text-sm font-medium text-foreground">
                Berat Badan Sebelum Hamil
                <div className="flex items-center gap-2">
                  <Input
                    id="bb-sebelum-hamil"
                    type="number"
                    min={0}
                    step="any"
                    value={bbSebelumHamil}
                    onChange={(e) => setBbSebelumHamil(e.target.value)}
                    className="flex-1"
                    placeholder="Contoh: 50"
                  />
                  <span className="shrink-0 text-sm text-muted-foreground">
                    kg
                  </span>
                </div>
              </label>
            </FormField>

            {/*
             * Tinggi Badan Sebelum Hamil — Number Input, suffix "cm".
             * (K2_Ibu_Hamil.md §Identitas › Field dan Tipe Input)
             */}
            <FormField>
              <div className="grid gap-2.5">
                <label className="grid gap-1.5 text-sm font-medium text-foreground">
                  Tinggi Badan Sebelum Hamil
                  <div className="flex items-center gap-2">
                    <Input
                      id="tb-sebelum-hamil"
                      type="number"
                      min={0}
                      step="any"
                      value={tbSebelumHamil}
                      onChange={(e) => setTbSebelumHamil(e.target.value)}
                      className="flex-1"
                      placeholder="Contoh: 165"
                    />
                    <span className="shrink-0 text-sm text-muted-foreground">
                      cm
                    </span>
                  </div>
                </label>

                {queueId && category ? (
                  <RiwayatDataAwalControls
                    idPrefix="ibu-hamil-data-awal"
                    isPersisted={isPersistedData1x}
                    isEditing={isEditingDataAwal}
                    isSaving={isSavingDataAwal}
                    requireConfirmation
                    editLabel="Edit Data Awal"
                    saveLabel="Simpan Data Awal"
                    confirmTitle="Koreksi Data Awal Kehamilan?"
                    confirmDescription="Perubahan ini akan memperbarui data awal kehamilan (jarak anak sebelumnya, hamil anak ke, BB dan TB sebelum hamil) sebagai acuan kunjungan berikutnya. Data usia kehamilan awal dan arsip kunjungan sebelumnya tidak akan berubah."
                    feedback={dataAwalFeedback}
                    onEdit={handleStartEditDataAwal}
                    onCancel={handleCancelEditDataAwal}
                    onSave={handleSaveDataAwal}
                  />
                ) : null}
              </div>
            </FormField>
          </>
        )}
      </FormSection>

      {/* ====================================================================
       * Section 1
       * (K2_Ibu_Hamil.md §Section 1)
       * ==================================================================== */}
      <FormSection title="Section 1">
        {/*
         * 1. Waktu ke Posyandu — Date picker
         *    Default hari ini; maks hari ini; masa depan dilarang.
         *    Format dd/mm/yyyy (browser native date input).
         *    (K2_Ibu_Hamil.md §Section 1 — Waktu ke Posyandu)
         */}
        <FormField>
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
                max={todayIso}
                value={waktuKePosyandu}
                onChange={handleWaktuKePosyanduChange}
                hasError={Boolean(waktuKePosyanduError)}
                placeholder="Pilih tanggal kunjungan..."
                ariaLabel="Waktu ke Posyandu (tanggal/bulan/tahun)"
              />
              <p className="text-xs text-muted-foreground font-normal">
                Terisi otomatis dengan tanggal hari ini
              </p>
              {waktuKePosyanduError && (
                <p className="text-xs text-destructive font-normal">{waktuKePosyanduError}</p>
              )}
            </div>
          </div>
        </FormField>

        {/*
         * 2. Usia Kehamilan — Number Input, prefix "Minggu ke-"
         *    Kunjungan pertama: diisi manual.
         *    Kunjungan berikutnya: read-only; nilai dari kalkulasi sistem.
         *    Freeze apabila status medis diubah ke Ibu Nifas atau dihapus.
         *    (K2_Ibu_Hamil.md §Section 1 — Usia Kehamilan)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Usia Kehamilan
            </span>
            {isKunjunganPertama ? (
              // Kunjungan pertama: kader mengisi manual.
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-sm text-muted-foreground">
                  Minggu ke-
                </span>
                <Input
                  id="usia-kehamilan"
                  type="number"
                  min={1}
                  step={1}
                  value={usiaKehamilanManual}
                  onChange={(e) => setUsiaKehamilanManual(e.target.value)}
                  className="flex-1"
                  placeholder="Contoh: 12"
                />
              </div>
            ) : (
              // Kunjungan berikutnya: nilai dihitung otomatis, read-only.
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-sm text-muted-foreground">
                  Minggu ke-
                </span>
                <Input
                  id="usia-kehamilan-kalkulasi"
                  type="text"
                  readOnly
                  aria-readonly="true"
                  value={
                    computedUsiaKehamilan !== null &&
                      computedUsiaKehamilan !== undefined
                      ? String(computedUsiaKehamilan)
                      : "—"
                  }
                  className="flex-1 bg-muted text-muted-foreground cursor-not-allowed"
                />
              </div>
            )}
            {!isKunjunganPertama && (
              <p
                className={cn(
                  "text-xs",
                  isKalkulasiFrozen
                    ? "font-medium text-amber-600"
                    : "text-muted-foreground",
                )}
              >
                {isKalkulasiFrozen
                  ? "Kalkulasi otomatis dihentikan (status medis sasaran telah berubah dari Ibu Hamil menjadi Ibu Nifas atau dihapus)."
                  : "Dihitung otomatis berdasarkan selisih waktu kunjungan dengan kunjungan pertama, dijumlahkan dengan usia kehamilan awal."}
              </p>
            )}
          </div>
        </FormField>
      </FormSection>

      {/* ====================================================================
       * Section 2
       * (K2_Ibu_Hamil.md §Section 2)
       * ==================================================================== */}
      <FormSection title="Section 2">
        {/*
         * Helper text & Indikator Rujukan Otomatis
         * (K2_Ibu_Hamil.md §Section 2)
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
         * 1. Berat Badan — Number Input, suffix "kg".
         * (K2_Ibu_Hamil.md §Section 2 — No. 1)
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
         * 2. Sesuai Kurva Buku KIA — evaluasi Berat Badan
         *    Choice Chips horizontal, single-select: Ya | Tidak
         *    (K2_Ibu_Hamil.md §Section 2 — No. 2)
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
         * 3. LiLA — Number Input, suffix "cm".
         * (K2_Ibu_Hamil.md §Section 2 — No. 3)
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
         * 4. KEK — Choice Chips single-select; auto-select dari LiLA.
         *    Field otomatis locked/read-only; perubahan manual via AutoFillField
         *    (Pop-Up Dialog "LAKUKAN PERUBAHAN OPSI?").
         *    Jika LiLA kosong, tidak ada yang terpilih.
         *    Perubahan manual tidak memengaruhi angka LiLA.
         *    (K2_Ibu_Hamil.md §Section 2 — No. 4; 04.md §16, §17)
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
         * 5. Sistole / Diastole — dua kolom Number Input yang terpisah dan
         *    disejajarkan secara visual dengan elemen "/" di antara keduanya.
         *    Suffix: "mmHg".
         *    (K2_Ibu_Hamil.md §Section 2 — No. 5)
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
         * 6. Sesuai Kurva Buku KIA — evaluasi Sistole/Diastole
         *    Choice Chips horizontal, single-select: Ya | Tidak
         *    (K2_Ibu_Hamil.md §Section 2 — No. 6)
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
       * (K2_Ibu_Hamil.md §Section 3)
       * ==================================================================== */}
      <FormSection title="Section 3">
        {/*
         * Helper text & Indikator Rujukan Otomatis
         * (K2_Ibu_Hamil.md §Section 3)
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
         *    Choice Chips horizontal, single-select: Ya | Tidak
         *    (K2_Ibu_Hamil.md §Section 3 — No. 1)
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
         *    Choice Chips horizontal, single-select: Ya | Tidak
         *    (K2_Ibu_Hamil.md §Section 3 — No. 2)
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
         *    Choice Chips horizontal, single-select: Ya | Tidak
         *    (K2_Ibu_Hamil.md §Section 3 — No. 3)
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
         *    Choice Chips horizontal, single-select: Ya | Tidak
         *    (K2_Ibu_Hamil.md §Section 3 — No. 4)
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
       * (K2_Ibu_Hamil.md §Section 4)
       * ==================================================================== */}
      <FormSection title="Section 4">
        {/*
         * Helper text
         * (K2_Ibu_Hamil.md §Section 4 — Helper text)
         */}
        <FormField>
          <div className="rounded-md bg-muted p-3">
            <HelperText>
              Jika Tidak Konsumsi Setiap Hari, maka berikan Edukasi.
            </HelperText>
          </div>
        </FormField>

        {/*
         * 1. Ibu Hamil mendapatkan TTD?
         *    Choice Chips horizontal, single-select: Ya | Tidak
         *    Jika "Ya" -> Number Input: helper text "Tuliskan jumlah tablet TTD"
         *    (K2_Ibu_Hamil.md §Section 4 — No. 1)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Ibu Hamil mendapatkan TTD?
            </span>
            <ChoiceChipGroup label="Ibu Hamil mendapatkan TTD?">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={ibuHamilMendapatkanTtd === option}
                  onToggle={() => handleMendapatkanTtdChange(option)}
                >
                  {option}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {ibuHamilMendapatkanTtd === "Ya" && (
          <FormField>
            <label className="grid gap-1.5 text-sm font-medium text-foreground">
              Jumlah Tablet TTD
              <Input
                id="s4-jumlah-tablet-ttd"
                type="number"
                min={0}
                step={1}
                value={jumlahTabletTtd}
                onChange={(e) => setJumlahTabletTtd(e.target.value)}
                placeholder="Contoh: 30"
              />
              <HelperText>Tuliskan jumlah tablet TTD</HelperText>
            </label>
          </FormField>
        )}

        {/*
         * 2. Ibu Hamil konsumsi TTD?
         *    Choice Chips horizontal, single-select: Setiap Hari | Tidak
         *    Ketergantungan: jika mendapatkan TTD = "Tidak", field dikunci/disable,
         *    outline icon gembok, tooltip "Hanya diisi jika sasaran mendapatkan TTD",
         *    dan nilai di-deselect.
         *    (K2_Ibu_Hamil.md §Section 4 — No. 2)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-foreground">
                2. Ibu Hamil konsumsi TTD?
              </span>
              {isKonsumsiTtdLocked && (
                <div
                  className="relative inline-flex items-center"
                  onMouseEnter={() => setShowTooltipTtd(true)}
                  onMouseLeave={() => setShowTooltipTtd(false)}
                  onFocus={() => setShowTooltipTtd(true)}
                  onBlur={() => setShowTooltipTtd(false)}
                  tabIndex={0}
                  role="note"
                  aria-label="Hanya diisi jika sasaran mendapatkan TTD"
                >
                  <Lock
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {showTooltipTtd && (
                    <div
                      role="tooltip"
                      className="absolute bottom-full left-1/2 z-50 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-gray-800 px-2.5 py-1 text-xs font-medium text-white shadow-lg pointer-events-none"
                    >
                      Hanya diisi jika sasaran mendapatkan TTD
                    </div>
                  )}
                </div>
              )}
            </div>
            <ChoiceChipGroup label="Ibu Hamil konsumsi TTD?">
              {KONSUMSI_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={ibuHamilKonsumsiTtd === option}
                  onToggle={() => {
                    if (!isKonsumsiTtdLocked) {
                      setIbuHamilKonsumsiTtd((prev) =>
                        prev === option ? null : option
                      );
                    }
                  }}
                  disabled={isKonsumsiTtdLocked}
                >
                  {option}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
            {isKonsumsiTtdLocked && (
              <p className="text-xs text-muted-foreground">
                Hanya diisi jika sasaran mendapatkan TTD
              </p>
            )}
          </div>
        </FormField>

        {/*
         * 3. Ibu Hamil mendapatkan PMT Bumil KEK?
         *    Choice Chips horizontal, single-select: Ya | Tidak
         *    Jika "Ya" -> Text Area: helper text "Tuliskan Komposisi dan Jumlah Porsi"
         *    (K2_Ibu_Hamil.md §Section 4 — No. 3)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              3. Ibu Hamil mendapatkan PMT Bumil KEK?
            </span>
            <ChoiceChipGroup label="Ibu Hamil mendapatkan PMT Bumil KEK?">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={ibuHamilMendapatkanPmt === option}
                  onToggle={() => handleMendapatkanPmtChange(option)}
                >
                  {option}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        {ibuHamilMendapatkanPmt === "Ya" && (
          <FormField>
            <label className="grid gap-1.5 text-sm font-medium text-foreground">
              Komposisi dan Jumlah Porsi PMT
              <Textarea
                id="s4-komposisi-jumlah-porsi-pmt"
                value={komposisiJumlahPorsiPmt}
                onChange={(e) => setKomposisiJumlahPorsiPmt(e.target.value)}
                placeholder="Tuliskan komposisi dan jumlah porsi PMT..."
                rows={3}
              />
              <HelperText>Tuliskan Komposisi dan Jumlah Porsi</HelperText>
            </label>
          </FormField>
        )}

        {/*
         * 4. Ibu Hamil konsumsi PMT Bumil KEK?
         *    Choice Chips horizontal, single-select: Setiap Hari | Tidak
         *    Ketergantungan: jika mendapatkan PMT = "Tidak", field dikunci/disable,
         *    outline icon gembok, tooltip "Hanya diisi jika sasaran mendapatkan PMT Bumil KEK",
         *    dan nilai di-deselect.
         *    (K2_Ibu_Hamil.md §Section 4 — No. 4)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-foreground">
                4. Ibu Hamil konsumsi PMT Bumil KEK?
              </span>
              {isKonsumsiPmtLocked && (
                <div
                  className="relative inline-flex items-center"
                  onMouseEnter={() => setShowTooltipPmt(true)}
                  onMouseLeave={() => setShowTooltipPmt(false)}
                  onFocus={() => setShowTooltipPmt(true)}
                  onBlur={() => setShowTooltipPmt(false)}
                  tabIndex={0}
                  role="note"
                  aria-label="Hanya diisi jika sasaran mendapatkan PMT Bumil KEK"
                >
                  <Lock
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {showTooltipPmt && (
                    <div
                      role="tooltip"
                      className="absolute bottom-full left-1/2 z-50 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-gray-800 px-2.5 py-1 text-xs font-medium text-white shadow-lg pointer-events-none"
                    >
                      Hanya diisi jika sasaran mendapatkan PMT Bumil KEK
                    </div>
                  )}
                </div>
              )}
            </div>
            <ChoiceChipGroup label="Ibu Hamil konsumsi PMT Bumil KEK?">
              {KONSUMSI_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={ibuHamilKonsumsiPmt === option}
                  onToggle={() => {
                    if (!isKonsumsiPmtLocked) {
                      setIbuHamilKonsumsiPmt((prev) =>
                        prev === option ? null : option
                      );
                    }
                  }}
                  disabled={isKonsumsiPmtLocked}
                >
                  {option}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
            {isKonsumsiPmtLocked && (
              <p className="text-xs text-muted-foreground">
                Hanya diisi jika sasaran mendapatkan PMT Bumil KEK
              </p>
            )}
          </div>
        </FormField>
      </FormSection>

      {/* ====================================================================
       * Section 5
       * (K2_Ibu_Hamil.md §Section 5)
       * ==================================================================== */}
      <FormSection title="Section 5">
        {/*
         * Helper text
         * (K2_Ibu_Hamil.md §Section 5 — Helper text)
         */}
        <FormField>
          <div className="rounded-md bg-muted p-3">
            <HelperText>
              Jika Tidak mengikuti kelas ibu hamil, berikan edukasi
            </HelperText>
          </div>
        </FormField>

        {/*
         * 1. Mengikuti Kelas Ibu?
         *    Choice Chips horizontal, single-select: Ya | Tidak
         *    (K2_Ibu_Hamil.md §Section 5 — No. 1)
         */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Mengikuti Kelas Ibu?
            </span>
            <ChoiceChipGroup label="Mengikuti Kelas Ibu?">
              {YA_TIDAK_OPTIONS.map((option) => (
                <ChoiceChip
                  key={option}
                  selected={mengikutiKelasIbu === option}
                  onToggle={() =>
                    setMengikutiKelasIbu((prev) =>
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
       * Section 6
       * (K2_Ibu_Hamil.md §Section 6)
       * ==================================================================== */}
      <FormSection title="Section 6">
        {/*
         * 1. Edukasi
         *    Choice Chips horizontal, single-select: Ya | Tidak
         *    Jika "Ya" -> Text Area, helper text: “Tulis edukasi yang diberikan”
         *    Jika "Tidak" -> Text Area, helper text: “Tulis alasan mengapa tidak diberikan edukasi”
         *    (K2_Ibu_Hamil.md §Section 6 — No. 1)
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
                id="s6-edukasi-ya"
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
                id="s6-edukasi-tidak"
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
         *    Choice Chips horizontal, single-select: Ya | Tidak
         *    Jika "Ya" -> Text Area, helper text: “Tulis rujukan yang diberikan”
         *    Jika "Tidak" -> Text Area, helper text: “Alasan/Keterangan (opsional)”
         *    (K2_Ibu_Hamil.md §Section 6 — No. 2)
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
                id="s6-rujuk-ya"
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
                id="s6-rujuk-tidak"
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

