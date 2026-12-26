"use client";

import { useEffect, useState } from "react";


import { FormField, FormSection } from "@/components/ui/form-section";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { HelperText } from "@/components/ui/helper-text";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import { Badge } from "@/components/ui/badge";
import { ChoiceChip, ChoiceChipGroup } from "@/components/ui/choice-chip";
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

// ─── Data 1x Manual — BB/TB Lahir ────────────────────────────────────────────
//
// Berat Badan Lahir dan Tinggi Badan Lahir adalah data identitas yang diisi
// 1x secara manual pada saat skrining pertama (K2_BayiBalitaApras.md §Identitas
// > Aturan Pengisian Data Identitas yang Diisi 1x secara Manual).
//
// - Kunjungan pertama (bbLahir === null && tbLahir === null):
//     Field ditampilkan sebagai Number Input dengan suffix kg/cm.
//     Kader mengisi secara manual.
//     Nilai disimpan di dalam payload_jawaban (JSONB) pada tabel hasil_skrining.
//
// - Kunjungan ke-2 dan seterusnya (bbLahir atau tbLahir non-null):
//     Field berubah menjadi teks biasa/read-only (terkunci).
//     Nilai berasal dari riwayat hasil_skrining kunjungan pertama.
//     Tidak dapat diubah oleh kader.
//
// - Data tetap disimpan secara permanen sebagai arsip riwayat medis.
// - Data tidak boleh dihapus oleh sistem.

/**
 * Number input dengan label dan suffix (kg/cm).
 * Digunakan untuk Berat Badan Lahir dan Tinggi Badan Lahir pada kunjungan pertama.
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
    <label htmlFor={id} className="grid gap-1.5 text-sm font-semibold text-foreground">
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
 * Field read-only (terkunci) untuk data 1x manual yang sudah diisi
 * pada kunjungan pertama. Ditampilkan sebagai teks biasa.
 * (K2_BayiBalitaApras.md §Identitas — Kunjungan Ke-2 dst.)
 */
function LockedNumberField({
  label,
  value,
  suffix,
}: Readonly<{ label: string; value: number | null; suffix: string }>) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-foreground">
      {label}
      <div className="flex items-center gap-2">
        <Input
          value={typeof value === "number" ? String(value) : "—"}
          readOnly
          aria-readonly="true"
          className="h-8 text-xs flex-1 bg-muted text-muted-foreground cursor-not-allowed"
        />
        <span className="shrink-0 text-xs text-muted-foreground">{suffix}</span>
      </div>
      <p className="text-[10px] text-muted-foreground italic">
        Diisi pada kunjungan pertama. Klik Edit Data Awal untuk mengubah.
      </p>
    </label>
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

export interface FormBayiBalitaAprasProps {
  queueId?: string;
  category?: QueueCategory;
  /** Nama warga dari master_warga. */
  nama?: string;
  /** Jenis kelamin warga dari master_warga. */
  jenisKelamin?: string;
  /** NIK warga dari master_warga. */
  nik?: string;
  /** Tanggal lahir warga dari master_warga. */
  tanggalLahir?: string;
  /** Usia (tahun) dari master_warga jika tersedia. */
  usia?: number;
  /**
   * Usia Bulan ditarik otomatis dari master warga.
   * Digunakan untuk logika penguncian field berdasarkan rentang usia.
   */
  usiaBulan: number;
  /** Nama Ibu dari master_warga. */
  namaIbu?: string | null;
  /** Nama Ayah dari master_warga. */
  namaAyah?: string | null;
  /** RT/RW dari master_warga. */
  rtRw?: string;
  /** No. HP dari master_warga. */
  noHp?: string | null;
  /**
   * Berat Badan Lahir dari kunjungan pertama (kg).
   * null  = belum pernah diisi; kader wajib mengisi pada kunjungan ini.
   */
  bbLahir: number | null;
  /**
   * Tinggi Badan Lahir dari kunjungan pertama (cm).
   * null  = belum pernah diisi; kader wajib mengisi pada kunjungan ini.
   */
  tbLahir: number | null;
  /**
   * Berat badan dari kunjungan bulan sebelumnya (kg).
   * null = tidak ada riwayat / status O; kader dapat mengisi manual jika kunjungan pertama.
   * non-null = komparasi otomatis dilakukan saat BB bulan ini diisi (Hadir Rutin).
   */
  bbBulanSebelumnya: number | null;
  /**
   * Status riwayat penimbangan bulan sebelumnya:
   * - "HADIR_RUTIN": Hadir tepat di bulan kalender sebelumnya (diff = 1 bulan) -> KBM otomatis dihitung
   * - "ABSEN_LEWAT_BULAN": Memiliki riwayat lama, tetapi absen pada bulan sebelumnya (diff > 1 bulan) -> Status O
   * - "BELUM_ADA_RIWAYAT": Belum pernah ditimbang sebelumnya (kunjungan pertama) -> Manual kader
   */
  statusPenimbanganSebelumnya?: "HADIR_RUTIN" | "ABSEN_LEWAT_BULAN" | "BELUM_ADA_RIWAYAT";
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
 * Target Kenaikan Berat Badan Minimal (KBM) dalam gram berdasarkan usia bulan sasaran saat ini
 * sesuai standar resmi Buku KIA / KMS Kementerian Kesehatan Republik Indonesia.
 */
export function getTargetKbmGram(usiaBulan: number): number {
  if (usiaBulan === 1) return 800; // 0,8 kg
  if (usiaBulan === 2) return 900; // 0,9 kg
  if (usiaBulan === 3) return 800; // 0,8 kg
  if (usiaBulan === 4) return 600; // 0,6 kg
  if (usiaBulan === 5) return 500; // 0,5 kg
  if (usiaBulan === 6) return 400; // 0,4 kg
  if (usiaBulan >= 7 && usiaBulan <= 11) return 300; // 0,3 kg
  if (usiaBulan >= 12 && usiaBulan <= 71) return 200; // 0,2 kg (1-6 tahun)
  if (usiaBulan > 71) return 200; // fallback jika ada anak di atas 71 bulan
  return 0; // Usia 0 bulan: tidak ada target KBM
}

/**
 * Evaluasi penentuan otomatis kesimpulan kenaikan berat badan (KBM) KMS.
 * Menggunakan pembulatan gram bulat Math.round(bb * 1000) untuk mencegah bug floating-point desimal komputer.
 */
export function hitungKesimpulanBbKbm(
  bbSekarangKg: number | string | null | undefined,
  bbBulanSebelumnyaKg: number | null | undefined,
  usiaBulan: number,
): "Berat badan naik (N)" | "Berat badan tidak naik (T)" | null {
  if (bbSekarangKg == null || bbSekarangKg === "" || typeof bbBulanSebelumnyaKg !== "number") {
    return null;
  }
  const normalizedStr = String(bbSekarangKg).replace(",", ".");
  const bbNum = parseFloat(normalizedStr);
  if (isNaN(bbNum)) return null;

  const bbSekarangGram = Math.round(bbNum * 1000);
  const bbBulanSebelumnyaGram = Math.round(bbBulanSebelumnyaKg * 1000);
  const deltaGram = bbSekarangGram - bbBulanSebelumnyaGram;
  const targetKbm = getTargetKbmGram(usiaBulan);

  return deltaGram >= targetKbm ? "Berat badan naik (N)" : "Berat badan tidak naik (T)";
}

/**
 * Form K2 Bayi/Balita/Apras.
 *
 * Menampilkan data Identitas warga diikuti field Berat Badan Lahir dan
 * Tinggi Badan Lahir sebagai bagian pertama dari form ini (di atas Section 1
 * yang memuat field klinis lainnya).
 *
 * - Jika bbLahir dan tbLahir null (kunjungan pertama): editable.
 * - Jika salah satu atau keduanya non-null (kunjungan ke-2+): read-only.
 */
export function FormBayiBalitaApras({
  queueId,
  category,
  nama = "",
  jenisKelamin = "",
  nik = "",
  tanggalLahir = "",
  usia,
  usiaBulan,
  namaIbu: initialNamaIbu = null,
  namaAyah: initialNamaAyah = null,
  rtRw = "",
  noHp: initialNoHp = null,
  bbLahir,
  tbLahir,
  bbBulanSebelumnya,
  statusPenimbanganSebelumnya,
  draftAnswers,
  onPayloadChange,
  onEditStateChange,
  onRiwayatDataAwalSaved,
  onRequirePetugas,
}: Readonly<FormBayiBalitaAprasProps>) {
  void usia;

  const isUsia0Bulan = usiaBulan === 0;
  const effectiveStatusPenimbangan: "HADIR_RUTIN" | "ABSEN_LEWAT_BULAN" | "BELUM_ADA_RIWAYAT" =
    statusPenimbanganSebelumnya ??
    (typeof bbBulanSebelumnya === "number" ? "HADIR_RUTIN" : "BELUM_ADA_RIWAYAT");

  // Kondisi 1: Usia 0 bulan ATAU sasaran baru pertama kali menimbang di posyandu (belum ada riwayat)
  const isKondisi1 = isUsia0Bulan || effectiveStatusPenimbangan === "BELUM_ADA_RIWAYAT";

  // Kondisi 3: Sasaran berusia >= 1 bulan, memiliki riwayat penimbangan lama, namun absen pada bulan sebelumnya
  const isKondisi3 = !isUsia0Bulan && effectiveStatusPenimbangan === "ABSEN_LEWAT_BULAN";

  // Kondisi 2: Sasaran berusia >= 1 bulan dan memiliki riwayat penimbangan dari kunjungan bulan sebelumnya
  const isKondisi2 = !isUsia0Bulan && effectiveStatusPenimbangan === "HADIR_RUTIN" && typeof bbBulanSebelumnya === "number";

  // Field data pelengkap yang dapat diisi jika belum ada di master_warga
  const isNamaIbuEditable = !initialNamaIbu;
  const [namaIbuDraft, setNamaIbuDraft] = useState<string>(
    () => (typeof draftAnswers?.nama_ibu === "string" ? draftAnswers.nama_ibu : initialNamaIbu ?? "")
  );

  const isNamaAyahEditable = !initialNamaAyah;
  const [namaAyahDraft, setNamaAyahDraft] = useState<string>(
    () => (typeof draftAnswers?.nama_ayah === "string" ? draftAnswers.nama_ayah : initialNamaAyah ?? "")
  );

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

  // State lokal data awal kelahiran agar UI langsung terbarui setelah koreksi disimpan
  const [savedBbLahir, setSavedBbLahir] = useState<number | null>(bbLahir);
  const [savedTbLahir, setSavedTbLahir] = useState<number | null>(tbLahir);
  const [isEditingDataAwal, setIsEditingDataAwal] = useState(false);
  const [isSavingDataAwal, setIsSavingDataAwal] = useState(false);
  const [dataAwalFeedback, setDataAwalFeedback] = useState<RiwayatDataAwalFeedback | null>(null);

  useEffect(() => {
    if (!isEditingDataAwal) {
      setSavedBbLahir(bbLahir);
      setSavedTbLahir(tbLahir);
    }
  }, [isEditingDataAwal, bbLahir, tbLahir]);

  useEffect(() => {
    return () => {
      onEditStateChange?.("K2_BAYI_BALITA_APRAS_DATA_AWAL", false);
    };
  }, [onEditStateChange]);

  const isPersistedDataAwal = savedBbLahir !== null || savedTbLahir !== null;

  // State input untuk kunjungan pertama atau mode koreksi data awal.
  const [bbLahirInput, setBbLahirInput] = useState<string>(() =>
    isPersistedDataAwal
      ? (bbLahir !== null ? String(bbLahir) : "")
      : (draftAnswers?.berat_badan_lahir != null ? String(draftAnswers.berat_badan_lahir) : ""),
  );
  const [tbLahirInput, setTbLahirInput] = useState<string>(() =>
    isPersistedDataAwal
      ? (tbLahir !== null ? String(tbLahir) : "")
      : (draftAnswers?.tinggi_badan_lahir != null ? String(draftAnswers.tinggi_badan_lahir) : ""),
  );

  function parseOptionalPositiveNumber(raw: string): number | null {
    const trimmed = raw.trim().replace(",", ".");
    if (!trimmed) return null;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : NaN;
  }

  function handleStartEditDataAwal() {
    setBbLahirInput(savedBbLahir !== null ? String(savedBbLahir) : "");
    setTbLahirInput(savedTbLahir !== null ? String(savedTbLahir) : "");
    setDataAwalFeedback(null);
    setIsEditingDataAwal(true);
    onEditStateChange?.("K2_BAYI_BALITA_APRAS_DATA_AWAL", true);
  }

  function handleCancelEditDataAwal() {
    setBbLahirInput(savedBbLahir !== null ? String(savedBbLahir) : "");
    setTbLahirInput(savedTbLahir !== null ? String(savedTbLahir) : "");
    setDataAwalFeedback(null);
    setIsEditingDataAwal(false);
    onEditStateChange?.("K2_BAYI_BALITA_APRAS_DATA_AWAL", false);
  }

  async function handleSaveDataAwal() {
    if (!queueId || !category || isSavingDataAwal) return;
    setDataAwalFeedback(null);

    const parsedBb = parseOptionalPositiveNumber(bbLahirInput);
    const parsedTb = parseOptionalPositiveNumber(tbLahirInput);

    if (Number.isNaN(parsedBb) || (parsedBb !== null && (parsedBb <= 0 || parsedBb > 30))) {
      setDataAwalFeedback({
        type: "error",
        message: "Berat Badan Lahir harus berupa angka lebih dari 0 dan maksimal 30 kg.",
      });
      return;
    }
    if (Number.isNaN(parsedTb) || (parsedTb !== null && (parsedTb <= 0 || parsedTb > 120))) {
      setDataAwalFeedback({
        type: "error",
        message: "Tinggi Badan Lahir harus berupa angka lebih dari 0 dan maksimal 120 cm.",
      });
      return;
    }
    if (parsedBb === null && parsedTb === null) {
      setDataAwalFeedback({
        type: "error",
        message: "Isi minimal salah satu dari Berat Badan Lahir atau Tinggi Badan Lahir.",
      });
      return;
    }

    setIsSavingDataAwal(true);
    const result = await saveRiwayatDataAwalClient(queueId, {
      category: "KLUSTER_2",
      blok: "K2_BAYI_BALITA_APRAS_DATA_AWAL",
      data: {
        berat_badan_lahir: parsedBb,
        tinggi_badan_lahir: parsedTb,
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

    if (result.payload.blok === "K2_BAYI_BALITA_APRAS_DATA_AWAL") {
      setSavedBbLahir(result.payload.data.berat_badan_lahir);
      setSavedTbLahir(result.payload.data.tinggi_badan_lahir);
      onRiwayatDataAwalSaved?.(result.payload);
    }

    setIsEditingDataAwal(false);
    onEditStateChange?.("K2_BAYI_BALITA_APRAS_DATA_AWAL", false);
    setDataAwalFeedback({
      type: "success",
      message: isPersistedDataAwal
        ? "Koreksi data awal kelahiran berhasil disimpan."
        : "Data awal kelahiran berhasil disimpan.",
    });
  }

  // Tanggal hari ini (WIB / Asia/Jakarta)
  const todayIso = getTodayJakartaDateString();

  // State input Section 1
  const [waktuKePosyandu, setWaktuKePosyandu] = useState<string>(
    () => (typeof draftAnswers?.waktu_ke_posyandu === "string" ? draftAnswers.waktu_ke_posyandu : todayIso)
  );
  const [checklistPerkembangan, setChecklistPerkembangan] = useState<
    "Lengkap" | "Tidak Lengkap" | null
  >(() => (draftAnswers?.checklist_perkembangan as "Lengkap" | "Tidak Lengkap") ?? null);

  // State input Section 2
  const [bbBayiBalita, setBbBayiBalita] = useState<string>(
    () => (draftAnswers?.berat_badan != null ? String(draftAnswers.berat_badan) : "")
  );
  const [kesimpulanBb, setKesimpulanBb] = useState<
    "Berat badan naik (N)" | "Berat badan tidak naik (T)" | null
  >(() => {
    if (isKondisi3) return null;
    if (isKondisi2 && draftAnswers?.berat_badan != null) {
      return hitungKesimpulanBbKbm(draftAnswers.berat_badan as number, bbBulanSebelumnya, usiaBulan);
    }
    return (draftAnswers?.kesimpulan_penimbangan_bb as "Berat badan naik (N)" | "Berat badan tidak naik (T)") ?? null;
  });
  type YaTidak = "Ya" | "Tidak";
  type KesimpulanBbUsia =
    | "Berat badan sangat kurang"
    | "Berat badan kurang"
    | "Berat badan normal"
    | "Risiko berat badan lebih";
  type KesimpulanPbTb =
    | "Sangat Pendek dan Pendek"
    | "Normal"
    | "Tinggi melebihi normal";
  type KesimpulanBbPbTb =
    | "Gizi Buruk"
    | "Gizi Kurang"
    | "Gizi Baik"
    | "Berisiko Gizi Lebih"
    | "Gizi Lebih"
    | "Obesitas";
  type KesimpulanLingkarKepala =
    | "Melebihi normal"
    | "Normal"
    | "Kurang dari normal";
  type HasilLila = "Gizi Kurang" | "Normal" | "Gizi Buruk";

  const [kesimpulanBbUsia, setKesimpulanBbUsia] = useState<KesimpulanBbUsia | null>(
    () => (draftAnswers?.kesimpulan_bb_usia as KesimpulanBbUsia) ?? null
  );
  const [pbTb, setPbTb] = useState<string>(
    () => (draftAnswers?.panjang_tinggi_badan != null ? String(draftAnswers.panjang_tinggi_badan) : "")
  );
  const [kesimpulanPbTb, setKesimpulanPbTb] = useState<KesimpulanPbTb | null>(
    () => (draftAnswers?.kesimpulan_pb_tb as KesimpulanPbTb) ?? null
  );
  const [kesimpulanBbPbTb, setKesimpulanBbPbTb] = useState<KesimpulanBbPbTb | null>(
    () => (draftAnswers?.kesimpulan_bb_pb_tb as KesimpulanBbPbTb) ?? null
  );
  const [lingkarKepala, setLingkarKepala] = useState<string>(
    () => (draftAnswers?.lingkar_kepala != null ? String(draftAnswers.lingkar_kepala) : "")
  );
  const [kesimpulanLingkarKepala, setKesimpulanLingkarKepala] = useState<KesimpulanLingkarKepala | null>(
    () => (draftAnswers?.kesimpulan_lingkar_kepala as KesimpulanLingkarKepala) ?? null
  );
  const [lila, setLila] = useState<string>(
    () => (draftAnswers?.lila != null ? String(draftAnswers.lila) : "")
  );
  const [hasilLila, setHasilLila] = useState<HasilLila | null>(
    () => (draftAnswers?.hasil_lila as HasilLila) ?? null
  );

  // State input Section 3
  const [batukTerusMenerus, setBatukTerusMenerus] = useState<YaTidak | null>(
    () => (draftAnswers?.batuk_terus_menerus as YaTidak) ?? null
  );
  const [demamLebih2Minggu, setDemamLebih2Minggu] = useState<YaTidak | null>(
    () => (draftAnswers?.demam_lebih_2_minggu as YaTidak) ?? null
  );
  const [bbTidakNaikTurun2Bulan, setBbTidakNaikTurun2Bulan] = useState<YaTidak | null>(
    () => (draftAnswers?.bb_tidak_naik_turun_2_bulan as YaTidak) ?? null
  );
  const [kontakEratPasienTbc, setKontakEratPasienTbc] = useState<YaTidak | null>(
    () => (draftAnswers?.kontak_erat_pasien_tbc as YaTidak) ?? null
  );

  // State input Section 4
  const [asiEksklusif, setAsiEksklusif] = useState<YaTidak | null>(
    () => (draftAnswers?.asi_eksklusif as YaTidak) ?? null
  );
  const [mpAsi, setMpAsi] = useState<YaTidak | null>(
    () => (draftAnswers?.mp_asi as YaTidak) ?? null
  );
  const [imunisasi, setImunisasi] = useState<YaTidak | null>(
    () => (draftAnswers?.imunisasi as YaTidak) ?? null
  );
  const [jenisImunisasi, setJenisImunisasi] = useState<string>(
    () => (typeof draftAnswers?.jenis_imunisasi === "string" ? draftAnswers.jenis_imunisasi : "")
  );
  const [vitaminA, setVitaminA] = useState<YaTidak | null>(
    () => (draftAnswers?.vitamin_a as YaTidak) ?? null
  );
  const [obatCacing, setObatCacing] = useState<YaTidak | null>(
    () => (draftAnswers?.obat_cacing as YaTidak) ?? null
  );
  const [mtPanganLokal, setMtPanganLokal] = useState<YaTidak | null>(
    () => (draftAnswers?.mt_pangan_lokal as YaTidak) ?? null
  );
  const [porsiMtPanganLokal, setPorsiMtPanganLokal] = useState<string>(
    () => (typeof draftAnswers?.porsi_mt_pangan_lokal === "string" ? draftAnswers.porsi_mt_pangan_lokal : "")
  );
  const [gejalaSakit, setGejalaSakit] = useState<YaTidak | null>(
    () => (draftAnswers?.gejala_sakit as YaTidak) ?? null
  );
  const [deskripsiGejalaSakit, setDeskripsiGejalaSakit] = useState<string>(
    () => (typeof draftAnswers?.deskripsi_gejala_sakit === "string" ? draftAnswers.deskripsi_gejala_sakit : "")
  );

  // State input Section 5
  const [edukasi, setEdukasi] = useState<YaTidak | null>(
    () => (draftAnswers?.edukasi as YaTidak) ?? null
  );
  const [deskripsiEdukasi, setDeskripsiEdukasi] = useState<string>(
    () => (typeof draftAnswers?.deskripsi_edukasi === "string" ? draftAnswers.deskripsi_edukasi : "")
  );
  const [rujuk, setRujuk] = useState<YaTidak | null>(
    () => (draftAnswers?.rujuk as YaTidak) ?? null
  );
  const [deskripsiRujuk, setDeskripsiRujuk] = useState<string>(
    () => (typeof draftAnswers?.deskripsi_rujuk === "string" ? draftAnswers.deskripsi_rujuk : "")
  );



  const isWajibRujukSection2 =
    kesimpulanBb === "Berat badan tidak naik (T)" ||
    kesimpulanBbUsia === "Berat badan sangat kurang" ||
    kesimpulanBbUsia === "Risiko berat badan lebih" ||
    kesimpulanPbTb === "Sangat Pendek dan Pendek" ||
    kesimpulanBbPbTb === "Gizi Buruk" ||
    kesimpulanBbPbTb === "Gizi Kurang" ||
    kesimpulanBbPbTb === "Berisiko Gizi Lebih" ||
    kesimpulanBbPbTb === "Gizi Lebih" ||
    kesimpulanBbPbTb === "Obesitas" ||
    kesimpulanLingkarKepala === "Melebihi normal" ||
    kesimpulanLingkarKepala === "Kurang dari normal" ||
    hasilLila === "Gizi Buruk" ||
    hasilLila === "Gizi Kurang";

  const gejalaSection3Count = [
    batukTerusMenerus,
    demamLebih2Minggu,
    bbTidakNaikTurun2Bulan,
    kontakEratPasienTbc,
  ].filter((v) => v === "Ya").length;

  const isWajibRujukSection3 = gejalaSection3Count >= 2;

  const handleBbChange = (val: string) => {
    // Normalisasi input angka: izinkan angka dan paling banyak satu tanda pemisah (, atau .)
    if (val !== "" && !/^[0-9]*[.,]?[0-9]*$/.test(val)) {
      return;
    }
    setBbBayiBalita(val);

    if (isKondisi2) {
      const hasil = hitungKesimpulanBbKbm(val, bbBulanSebelumnya, usiaBulan);
      setKesimpulanBb(hasil);
    } else if (isKondisi3) {
      setKesimpulanBb(null);
    }
    // Kondisi 1: kader bebas memilih secara manual
  };

  // Sinkronisasi otomatis kesimpulan BB saat kondisi atau nilai berubah
  useEffect(() => {
    if (isKondisi3) {
      if (kesimpulanBb !== null) {
        setKesimpulanBb(null);
      }
    } else if (isKondisi2) {
      const hasil = hitungKesimpulanBbKbm(bbBayiBalita, bbBulanSebelumnya, usiaBulan);
      if (hasil !== kesimpulanBb) {
        setKesimpulanBb(hasil);
      }
    }
  }, [isKondisi2, isKondisi3, bbBayiBalita, bbBulanSebelumnya, usiaBulan, kesimpulanBb]);

  /**
   * Default terkunci pada kunjungan ke-2+; terbuka saat kunjungan ke-1 atau saat mode Edit Data Awal aktif.
   */
  const isLocked = isPersistedDataAwal && !isEditingDataAwal;

  useEffect(() => {
    const bbLahirVal = isLocked
      ? savedBbLahir
      : bbLahirInput
        ? parseFloat(bbLahirInput.replace(",", "."))
        : null;
    const tbLahirVal = isLocked
      ? savedTbLahir
      : tbLahirInput
        ? parseFloat(tbLahirInput.replace(",", "."))
        : null;
    const bbNum = bbBayiBalita ? parseFloat(bbBayiBalita.replace(",", ".")) : null;
    const pbTbNum = pbTb ? parseFloat(pbTb.replace(",", ".")) : null;
    const lkNum = lingkarKepala ? parseFloat(lingkarKepala.replace(",", ".")) : null;
    const lilaNum = lila ? parseFloat(lila.replace(",", ".")) : null;

    const answers: Record<string, unknown> = {
      usia_bulan: usiaBulan,
      nama_ibu: namaIbuDraft || null,
      nama_ayah: namaAyahDraft || null,
      no_hp: noHpDraft || null,
      berat_badan_lahir: bbLahirVal !== null && !isNaN(bbLahirVal) ? bbLahirVal : null,
      tinggi_badan_lahir: tbLahirVal !== null && !isNaN(tbLahirVal) ? tbLahirVal : null,
      waktu_ke_posyandu: waktuKePosyandu,
      checklist_perkembangan: checklistPerkembangan,
      berat_badan: bbNum !== null && !isNaN(bbNum) ? bbNum : null,
      kesimpulan_penimbangan_bb: isKondisi3 ? null : kesimpulanBb,
      kesimpulan_bb_usia: kesimpulanBbUsia,
      panjang_tinggi_badan: pbTbNum,
      kesimpulan_pb_tb: kesimpulanPbTb,
      kesimpulan_bb_pb_tb: kesimpulanBbPbTb,
      lingkar_kepala: lkNum,
      kesimpulan_lingkar_kepala: kesimpulanLingkarKepala,
      lila: lilaNum,
      hasil_lila: hasilLila,
      batuk_terus_menerus: batukTerusMenerus,
      demam_lebih_2_minggu: demamLebih2Minggu,
      bb_tidak_naik_turun_2_bulan: bbTidakNaikTurun2Bulan,
      kontak_erat_pasien_tbc: kontakEratPasienTbc,
      asi_eksklusif: asiEksklusif,
      mp_asi: mpAsi,
      imunisasi: imunisasi,
      jenis_imunisasi: jenisImunisasi || null,
      vitamin_a: vitaminA,
      obat_cacing: obatCacing,
      mt_pangan_lokal: mtPanganLokal,
      porsi_mt_pangan_lokal: porsiMtPanganLokal || null,
      gejala_sakit: gejalaSakit,
      deskripsi_gejala_sakit: deskripsiGejalaSakit || null,
      edukasi: edukasi,
      deskripsi_edukasi: deskripsiEdukasi || null,
      rujuk: rujuk,
      deskripsi_rujuk: deskripsiRujuk || null,
    };

    const errors: string[] = [];
    if (noHpError) errors.push(noHpError);
    if (!checklistPerkembangan) errors.push("Checklist perkembangan pada Section 1 wajib dipilih.");
    if (!imunisasi) errors.push("Pilihan imunisasi pada Section 4 wajib dipilih.");
    if (imunisasi === "Ya" && !jenisImunisasi?.trim()) errors.push("Jenis imunisasi wajib diisi jika memilih Ya.");
    if (!mtPanganLokal) errors.push("Pilihan MT Pangan Lokal pada Section 4 wajib dipilih.");
    if (mtPanganLokal === "Ya" && !porsiMtPanganLokal?.trim()) errors.push("Porsi MT Pangan Lokal wajib diisi jika memilih Ya.");
    if (!gejalaSakit) errors.push("Pilihan gejala sakit pada Section 4 wajib dipilih.");
    if (gejalaSakit === "Ya" && !deskripsiGejalaSakit?.trim()) errors.push("Keterangan gejala sakit wajib diisi jika memilih Ya.");
    if (!edukasi) errors.push("Pilihan edukasi pada Section 5 wajib dipilih.");
    if (edukasi === "Ya" && !deskripsiEdukasi?.trim()) errors.push("Keterangan edukasi pada Section 5 wajib diisi.");
    if (edukasi === "Tidak" && !deskripsiEdukasi?.trim()) errors.push("Alasan tidak diberikan edukasi pada Section 5 wajib diisi.");
    if (!rujuk) errors.push("Pilihan rujuk pada Section 5 wajib dipilih.");
    if (rujuk === "Ya" && !deskripsiRujuk?.trim()) errors.push("Tulis rujukan yang diberikan pada Section 5 jika memilih Ya.");

    onPayloadChange?.({
      answers,
      kesimpulanRujukan: isWajibRujukSection2 || isWajibRujukSection3,
      indikatorTbcPositif: isWajibRujukSection3,
      isValid: errors.length === 0,
      errors,
    });
  }, [
    isLocked, savedBbLahir, savedTbLahir, bbLahirInput, tbLahirInput, usiaBulan, isKondisi3,
    namaIbuDraft, namaAyahDraft, noHpDraft, noHpError,
    waktuKePosyandu, checklistPerkembangan,
    bbBayiBalita, kesimpulanBb, kesimpulanBbUsia, pbTb, kesimpulanPbTb, kesimpulanBbPbTb,
    lingkarKepala, kesimpulanLingkarKepala, lila, hasilLila,
    batukTerusMenerus, demamLebih2Minggu, bbTidakNaikTurun2Bulan, kontakEratPasienTbc,
    asiEksklusif, mpAsi, imunisasi, jenisImunisasi, vitaminA, obatCacing,
    mtPanganLokal, porsiMtPanganLokal, gejalaSakit, deskripsiGejalaSakit,
    edukasi, deskripsiEdukasi, rujuk, deskripsiRujuk,
    isWajibRujukSection2, isWajibRujukSection3, onPayloadChange,
  ]);


  return (
    <div className="space-y-8">
      <FormSection title="Identitas">
        <FormField>
          <div className="grid gap-3 md:grid-cols-2">
            <AutoFillLockedField
              id="identitas-bba-nama"
              label="Nama"
              value={nama || "-"}
            />
            <AutoFillLockedField
              id="identitas-bba-jenis-kelamin"
              label="Jenis Kelamin"
              value={formatJenisKelamin(jenisKelamin)}
            />
            <AutoFillLockedField
              id="identitas-bba-nik"
              label="NIK"
              value={nik || "-"}
            />
            <AutoFillLockedField
              id="identitas-bba-tanggal-lahir"
              label="Tanggal Lahir"
              value={formatTanggalDisplay(tanggalLahir)}
            />
            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
              No. HP
              <Input
                id="identitas-bba-no-hp"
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
              id="identitas-bba-rt-rw"
              label="RT/RW"
              value={rtRw || "-"}
            />

            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
              Nama Ibu
              <Input
                id="identitas-bba-nama-ibu"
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
                id="identitas-bba-nama-ayah"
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
         * Berat Badan Lahir & Tinggi Badan Lahir — Data 1x Manual
         * (K2_BayiBalitaApras.md §Identitas)
         */}
        <FormField>
          <div className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              {isLocked ? (
                <>
                  <LockedNumberField
                    label="Berat Badan Lahir"
                    value={savedBbLahir}
                    suffix="kg"
                  />
                  <LockedNumberField
                    label="Tinggi Badan Lahir"
                    value={savedTbLahir}
                    suffix="cm"
                  />
                </>
              ) : (
                <>
                  <NumberInputWithSuffix
                    id="bb-lahir-input"
                    label="Berat Badan Lahir"
                    suffix="kg"
                    value={bbLahirInput}
                    onChange={setBbLahirInput}
                    placeholder="Contoh: 3.2"
                  />
                  <NumberInputWithSuffix
                    id="tb-lahir-input"
                    label="Tinggi Badan Lahir"
                    suffix="cm"
                    value={tbLahirInput}
                    onChange={setTbLahirInput}
                    placeholder="Contoh: 50"
                  />
                </>
              )}
            </div>

            {queueId && category ? (
              <RiwayatDataAwalControls
                idPrefix="bba-data-awal"
                isPersisted={isPersistedDataAwal}
                isEditing={isEditingDataAwal}
                isSaving={isSavingDataAwal}
                requireConfirmation
                editLabel="Edit Data Awal"
                saveLabel="Simpan Data Awal"
                confirmTitle="Koreksi Data Awal Kelahiran?"
                confirmDescription="Perubahan ini akan memperbarui Berat Badan Lahir dan Tinggi Badan Lahir sebagai data acuan kunjungan berikutnya. Arsip hasil kunjungan sebelumnya tidak akan berubah."
                feedback={dataAwalFeedback}
                onEdit={handleStartEditDataAwal}
                onCancel={handleCancelEditDataAwal}
                onSave={handleSaveDataAwal}
              />
            ) : null}
          </div>
        </FormField>
      </FormSection>

      <FormSection title="Section 1">
        <FormField>
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            1. Usia Bulan
            <Input
              value={`${usiaBulan} bulan`}
              readOnly
              className="bg-muted text-muted-foreground cursor-not-allowed"
            />
            <span className="text-xs text-muted-foreground font-normal">
              Ditarik otomatis dari master warga. Nilai akan disimpan secara
              permanen saat disubmit.
            </span>
          </label>
        </FormField>

        <FormField>
          <div className="grid gap-1.5 w-full text-sm font-medium text-foreground">
            <div className="flex items-center justify-between gap-3 w-full">
              <label htmlFor="field-waktu-ke-posyandu">
                2. Waktu ke Posyandu
              </label>
              <Badge data-badge="auto-fill" variant="info" className="text-[10px] font-bold text-black">
                Terisi Otomatis
              </Badge>
            </div>
            <div className="max-w-xs space-y-1.5">
              <DatepickerDMY
                id="field-waktu-ke-posyandu"
                disabled
                max={todayIso}
                value={waktuKePosyandu}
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

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              3. Checklist Perkembangan
            </span>
            <ChoiceChipGroup id="field-checklist-perkembangan">
              <ChoiceChip
                selected={checklistPerkembangan === "Lengkap"}
                onToggle={() =>
                  setChecklistPerkembangan((prev) =>
                    prev === "Lengkap" ? null : "Lengkap"
                  )
                }
              >
                Lengkap
              </ChoiceChip>
              <ChoiceChip
                selected={checklistPerkembangan === "Tidak Lengkap"}
                onToggle={() =>
                  setChecklistPerkembangan((prev) =>
                    prev === "Tidak Lengkap" ? null : "Tidak Lengkap"
                  )
                }
              >
                Tidak Lengkap
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        </FormField>
      </FormSection>

      <FormSection title="Section 2">
        <FormField>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3">
            <HelperText>
              Jika ditemukan Bayi/Balita/Apras dengan hasil Penimbangan BB tidak
              Naik/BGM/Atas Garis Oranye/Gizi Kurang/Gizi Buruk/Berisiko Gizi
              Lebih/Gizi Lebih/Obesitas atau hasil pengukuran PB/TB/Usia sangat
              pendek/pendek, atau hasil pengukuran lingkar kepala
              makrosefali/mikrosefali, atau hasil pengukuran Lingkar Lengan Atas
              warna merah, maka sasaran wajib rujuk.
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

        <FormField>
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            1. Berat Badan Sasaran
            <div className="flex items-center gap-2">
              <Input
                type="text"
                inputMode="decimal"
                value={bbBayiBalita}
                onChange={(e) => handleBbChange(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 9"
              />
              <span className="shrink-0 text-sm text-muted-foreground">kg</span>
            </div>
          </label>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground flex items-center gap-2">
              2. Kesimpulan Hasil Penimbangan BB sasaran dibandingkan bulan sebelumnya
            </span>
            <ChoiceChipGroup>
              <ChoiceChip
                selected={kesimpulanBb === "Berat badan naik (N)"}
                onToggle={() => {
                  if (isKondisi1) {
                    setKesimpulanBb((prev) =>
                      prev === "Berat badan naik (N)"
                        ? null
                        : "Berat badan naik (N)"
                    );
                  }
                }}
                disabled={isKondisi2 || isKondisi3}
              >
                Berat badan naik (N)
              </ChoiceChip>
              <ChoiceChip
                selected={kesimpulanBb === "Berat badan tidak naik (T)"}
                onToggle={() => {
                  if (isKondisi1) {
                    setKesimpulanBb((prev) =>
                      prev === "Berat badan tidak naik (T)"
                        ? null
                        : "Berat badan tidak naik (T)"
                    );
                  }
                }}
                disabled={isKondisi2 || isKondisi3}
              >
                Berat badan tidak naik (T)
              </ChoiceChip>
            </ChoiceChipGroup>
            {isKondisi2 && (
              <p className="text-xs text-muted-foreground">
                {`Dihitung otomatis: Target KBM usia ${usiaBulan} bulan minimal +${getTargetKbmGram(usiaBulan)} gram dari bulan lalu.`}
              </p>
            )}
            {isKondisi3 && (
              <p className="text-xs text-muted-foreground font-medium">
                O atau Tidak Ditimbang Bulan Lalu
              </p>
            )}
          </div>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground flex items-center gap-2">
              3. Kesimpulan Hasil Pengukuran BB/Usia 0-71 bulan
            </span>
            <ChoiceChipGroup>
              {(
                [
                  "Berat badan sangat kurang",
                  "Berat badan kurang",
                  "Berat badan normal",
                  "Risiko berat badan lebih",
                ] as const
              ).map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={kesimpulanBbUsia === opt}
                  onToggle={() => {
                    setKesimpulanBbUsia((prev) =>
                      prev === opt ? null : opt
                    );
                  }}
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        <FormField>
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            4. Panjang/Tinggi Badan Sasaran
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                step="any"
                value={pbTb}
                onChange={(e) => setPbTb(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 75"
              />
              <span className="shrink-0 text-sm text-muted-foreground">cm</span>
            </div>
          </label>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground flex items-center gap-2">
              5. Kesimpulan Hasil Pengukuran PB/TB usia 0-71 bulan
            </span>
            <ChoiceChipGroup>
              {(
                [
                  "Sangat Pendek dan Pendek",
                  "Normal",
                  "Tinggi melebihi normal",
                ] as const
              ).map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={kesimpulanPbTb === opt}
                  onToggle={() => {
                    setKesimpulanPbTb((prev) =>
                      prev === opt ? null : opt
                    );
                  }}
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground flex items-center gap-2">
              6. Kesimpulan Hasil Pengukuran BB/PB atau BB/TB
            </span>
            <ChoiceChipGroup>
              {(
                [
                  "Gizi Buruk",
                  "Gizi Kurang",
                  "Gizi Baik",
                  "Berisiko Gizi Lebih",
                  "Gizi Lebih",
                  "Obesitas",
                ] as const
              ).map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={kesimpulanBbPbTb === opt}
                  onToggle={() => {
                    setKesimpulanBbPbTb((prev) =>
                      prev === opt ? null : opt
                    );
                  }}
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>

        <FormField>
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            7. Lingkar Kepala Sasaran
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                step="any"
                value={lingkarKepala}
                onChange={(e) => setLingkarKepala(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 45"
              />
              <span className="shrink-0 text-sm text-muted-foreground">cm</span>
            </div>
          </label>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground flex items-center gap-2">
              8. Kesimpulan Hasil Pengukuran Lingkar Kepala 0-71 bulan
            </span>
            <ChoiceChipGroup>
              {(["Melebihi normal", "Normal", "Kurang dari normal"] as const).map(
                (opt) => (
                  <ChoiceChip
                    key={opt}
                    selected={kesimpulanLingkarKepala === opt}
                    onToggle={() => {
                      setKesimpulanLingkarKepala((prev) =>
                        prev === opt ? null : opt
                      );
                    }}
                  >
                    {opt}
                  </ChoiceChip>
                )
              )}
            </ChoiceChipGroup>
          </div>
        </FormField>

        <FormField>
          <label className="grid gap-1.5 text-sm font-medium text-foreground">
            <div className="flex items-center gap-2">
              9. LiLA Sasaran
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                step="any"
                value={lila}
                onChange={(e) => setLila(e.target.value)}
                className="flex-1"
                placeholder="Contoh: 13"
              />
              <span className="shrink-0 text-sm text-muted-foreground">cm</span>
            </div>
          </label>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground flex items-center gap-2">
              10. Hasil LiLA Sasaran
            </span>
            <ChoiceChipGroup>
              {(["Gizi Kurang", "Normal", "Gizi Buruk"] as const).map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={hasilLila === opt}
                  onToggle={() => {
                    setHasilLila((prev) => (prev === opt ? null : opt));
                  }}
                >
                  {opt}
                </ChoiceChip>
              ))}
            </ChoiceChipGroup>
          </div>
        </FormField>
      </FormSection>

      <FormSection title="Section 3">
        <FormField>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3">
            <HelperText>Jika 2 gejala terpenuhi, maka sasaran wajib rujuk.</HelperText>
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

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Batuk terus menerus
            </span>
            <ChoiceChipGroup>
              <ChoiceChip
                selected={batukTerusMenerus === "Ya"}
                onToggle={() =>
                  setBatukTerusMenerus((prev) => (prev === "Ya" ? null : "Ya"))
                }
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={batukTerusMenerus === "Tidak"}
                onToggle={() =>
                  setBatukTerusMenerus((prev) =>
                    prev === "Tidak" ? null : "Tidak"
                  )
                }
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Demam lebih dari ≥2 minggu
            </span>
            <ChoiceChipGroup>
              <ChoiceChip
                selected={demamLebih2Minggu === "Ya"}
                onToggle={() =>
                  setDemamLebih2Minggu((prev) => (prev === "Ya" ? null : "Ya"))
                }
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={demamLebih2Minggu === "Tidak"}
                onToggle={() =>
                  setDemamLebih2Minggu((prev) =>
                    prev === "Tidak" ? null : "Tidak"
                  )
                }
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut
            </span>
            <ChoiceChipGroup>
              <ChoiceChip
                selected={bbTidakNaikTurun2Bulan === "Ya"}
                onToggle={() =>
                  setBbTidakNaikTurun2Bulan((prev) =>
                    prev === "Ya" ? null : "Ya"
                  )
                }
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={bbTidakNaikTurun2Bulan === "Tidak"}
                onToggle={() =>
                  setBbTidakNaikTurun2Bulan((prev) =>
                    prev === "Tidak" ? null : "Tidak"
                  )
                }
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              4. Kontak erat dengan Pasien TBC
            </span>
            <ChoiceChipGroup>
              <ChoiceChip
                selected={kontakEratPasienTbc === "Ya"}
                onToggle={() =>
                  setKontakEratPasienTbc((prev) =>
                    prev === "Ya" ? null : "Ya"
                  )
                }
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={kontakEratPasienTbc === "Tidak"}
                onToggle={() =>
                  setKontakEratPasienTbc((prev) =>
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

      <FormSection title="Section 4">
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground flex items-center gap-2">
              1. ASI Eksklusif
            </span>
            <ChoiceChipGroup>
              <ChoiceChip
                selected={asiEksklusif === "Ya"}
                onToggle={() => {
                  setAsiEksklusif((prev) => (prev === "Ya" ? null : "Ya"));
                }}
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={asiEksklusif === "Tidak"}
                onToggle={() => {
                  setAsiEksklusif((prev) =>
                    prev === "Tidak" ? null : "Tidak"
                  );
                }}
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground flex items-center gap-2">
              2. MP ASI
            </span>
            <ChoiceChipGroup>
              <ChoiceChip
                selected={mpAsi === "Ya"}
                onToggle={() => {
                  setMpAsi((prev) => (prev === "Ya" ? null : "Ya"));
                }}
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={mpAsi === "Tidak"}
                onToggle={() => {
                  setMpAsi((prev) => (prev === "Tidak" ? null : "Tidak"));
                }}
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              3. Imunisasi (Lengkap sesuai usia)
            </span>
            <ChoiceChipGroup id="field-imunisasi">
              <ChoiceChip
                selected={imunisasi === "Ya"}
                onToggle={() => {
                  setImunisasi((prev) => {
                    if (prev === "Ya") {
                      setJenisImunisasi("");
                      return null;
                    }
                    return "Ya";
                  });
                }}
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={imunisasi === "Tidak"}
                onToggle={() => {
                  setImunisasi((prev) => {
                    setJenisImunisasi("");
                    return prev === "Tidak" ? null : "Tidak";
                  });
                }}
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
            {imunisasi === "Ya" && (
              <div className="mt-2">
                <Input
                  id="field-jenis-imunisasi"
                  value={jenisImunisasi}
                  onChange={(e) => setJenisImunisasi(e.target.value)}
                  placeholder="Sebutkan Jenis imunisasi yang diberikan"
                />
              </div>
            )}
          </div>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground flex items-center gap-2">
              4. Vitamin A
            </span>
            <ChoiceChipGroup>
              <ChoiceChip
                selected={vitaminA === "Ya"}
                onToggle={() => {
                  setVitaminA((prev) => (prev === "Ya" ? null : "Ya"));
                }}
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={vitaminA === "Tidak"}
                onToggle={() => {
                  setVitaminA((prev) => (prev === "Tidak" ? null : "Tidak"));
                }}
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground flex items-center gap-2">
              5. Obat Cacing
            </span>
            <ChoiceChipGroup>
              <ChoiceChip
                selected={obatCacing === "Ya"}
                onToggle={() => {
                  setObatCacing((prev) => (prev === "Ya" ? null : "Ya"));
                }}
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={obatCacing === "Tidak"}
                onToggle={() => {
                  setObatCacing((prev) =>
                    prev === "Tidak" ? null : "Tidak"
                  );
                }}
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              6. MT Pangan Lokal Untuk Pemulihan (Konsumsi patuh)
            </span>
            <ChoiceChipGroup id="field-mt-pangan-lokal">
              <ChoiceChip
                selected={mtPanganLokal === "Ya"}
                onToggle={() => {
                  setMtPanganLokal((prev) => {
                    if (prev === "Ya") {
                      setPorsiMtPanganLokal("");
                      return null;
                    }
                    return "Ya";
                  });
                }}
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={mtPanganLokal === "Tidak"}
                onToggle={() => {
                  setMtPanganLokal((prev) => {
                    setPorsiMtPanganLokal("");
                    return prev === "Tidak" ? null : "Tidak";
                  });
                }}
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
            {mtPanganLokal === "Ya" && (
              <div className="mt-2">
                <Input
                  id="field-porsi-mt-pangan-lokal"
                  value={porsiMtPanganLokal}
                  onChange={(e) => setPorsiMtPanganLokal(e.target.value)}
                  placeholder="Jika nakes memberikan MT sebutkan porsi"
                />
              </div>
            )}
          </div>
        </FormField>

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              7. Gejala Sakit
            </span>
            <ChoiceChipGroup id="field-gejala-sakit">
              <ChoiceChip
                selected={gejalaSakit === "Ya"}
                onToggle={() => {
                  setGejalaSakit((prev) => {
                    if (prev === "Ya") {
                      setDeskripsiGejalaSakit("");
                      return null;
                    }
                    return "Ya";
                  });
                }}
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={gejalaSakit === "Tidak"}
                onToggle={() => {
                  setGejalaSakit((prev) => {
                    setDeskripsiGejalaSakit("");
                    return prev === "Tidak" ? null : "Tidak";
                  });
                }}
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
            {gejalaSakit === "Ya" && (
              <div className="mt-2">
                <Input
                  id="field-deskripsi-gejala-sakit"
                  value={deskripsiGejalaSakit}
                  onChange={(e) => setDeskripsiGejalaSakit(e.target.value)}
                  placeholder="Sebutkan gejala penyakit"
                />
              </div>
            )}
          </div>
        </FormField>
      </FormSection>

      <FormSection title="Section 5">
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Edukasi
            </span>
            <ChoiceChipGroup id="field-edukasi" label="Edukasi">
              <ChoiceChip
                selected={edukasi === "Ya"}
                onToggle={() => {
                  setEdukasi((prev) => {
                    if (prev === "Ya") {
                      setDeskripsiEdukasi("");
                      return null;
                    }
                    setDeskripsiEdukasi("");
                    return "Ya";
                  });
                }}
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={edukasi === "Tidak"}
                onToggle={() => {
                  setEdukasi((prev) => {
                    setDeskripsiEdukasi("");
                    return prev === "Tidak" ? null : "Tidak";
                  });
                }}
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        </FormField>

        {edukasi === "Ya" && (
          <FormField>
            <label className="grid gap-1.5 text-sm font-medium text-foreground">
              Tulis Edukasi yang Diberikan
              <Textarea
                id="field-deskripsi-edukasi"
                value={deskripsiEdukasi}
                onChange={(e) => setDeskripsiEdukasi(e.target.value)}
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
                id="field-deskripsi-edukasi"
                value={deskripsiEdukasi}
                onChange={(e) => setDeskripsiEdukasi(e.target.value)}
                placeholder="Tulis alasan mengapa tidak diberikan edukasi..."
                rows={3}
              />
              <HelperText>Tulis alasan mengapa tidak diberikan edukasi</HelperText>
            </label>
          </FormField>
        )}

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Rujuk
            </span>
            <ChoiceChipGroup id="field-rujuk" label="Rujuk">
              <ChoiceChip
                selected={rujuk === "Ya"}
                onToggle={() => {
                  setRujuk((prev) => {
                    if (prev === "Ya") {
                      setDeskripsiRujuk("");
                      return null;
                    }
                    setDeskripsiRujuk("");
                    return "Ya";
                  });
                }}
              >
                Ya
              </ChoiceChip>
              <ChoiceChip
                selected={rujuk === "Tidak"}
                onToggle={() => {
                  setRujuk((prev) => {
                    setDeskripsiRujuk("");
                    return prev === "Tidak" ? null : "Tidak";
                  });
                }}
              >
                Tidak
              </ChoiceChip>
            </ChoiceChipGroup>
          </div>
        </FormField>

        {rujuk === "Ya" && (
          <FormField>
            <label className="grid gap-1.5 text-sm font-medium text-foreground">
              Tulis Rujukan yang Diberikan
              <Textarea
                id="field-deskripsi-rujuk"
                value={deskripsiRujuk}
                onChange={(e) => setDeskripsiRujuk(e.target.value)}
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
                id="field-deskripsi-rujuk"
                value={deskripsiRujuk}
                onChange={(e) => setDeskripsiRujuk(e.target.value)}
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
