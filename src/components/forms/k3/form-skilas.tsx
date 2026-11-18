"use client";

import { useEffect, useState } from "react";

import { ChoiceChip, ChoiceChipGroup } from "@/components/ui/choice-chip";
import { Badge } from "@/components/ui/badge";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import { FormField, FormSection } from "@/components/ui/form-section";
import { HelperText } from "@/components/ui/helper-text";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn, formatJenisKelamin, formatStatusPernikahan, getTodayJakartaDateString } from "@/lib/utils";
import {
  INDIKATOR_KEMAMPUAN_OPTIONS,
  type IndikatorKemampuanOption,
  INDIKATOR_GEJALA_OPTIONS,
  type IndikatorGejalaOption,
  TES_BISIK_OPTIONS,
  type TesBisikOption,
  EDUKASI_RUJUK_SKILAS_OPTIONS,
  type EdukasiRujukSkilasOption,
  evaluasiIndikatorSection2Skilas,
} from "@/lib/validations/k3-skilas";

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

export interface FormSkilasProps {
  /**
   * Usia saat ini dari master_warga.
   * Wajib di-snapshot ke payload_jawaban saat Simpan agar nilai permanen.
   * (K3_Skilas.md §Identitas – Usia)
   */
  usia: number;

  /**
   * Data identitas tambahan dari master_warga.
   */
  nama?: string;
  jenisKelamin?: string;
  nik?: string;
  tanggalLahir?: string;
  statusPernikahan?: string | null;
  rtRw?: string;
  noHp?: string | null;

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
}

/**
 * Form Skrining K3 - SKILAS (Skrining Lansia Sederhana)
 * Dokumen Sumber: _Global/K3_Skilas.md
 * Dokumen Spesifik: _Spesifik/Kluster3_Form_Skrining.md (§8.2, §8.3, §10.2, §11)
 * Scope: Identitas, Section 1, Section 2, Section 3
 */
export function FormSkilas({
  usia,
  nama = "",
  jenisKelamin = "",
  nik = "",
  tanggalLahir = "",
  statusPernikahan = null,
  rtRw = "",
  noHp: initialNoHp = null,
  draftAnswers,
  onPayloadChange,
}: Readonly<FormSkilasProps>) {
  // ─── Identitas State: No HP ────────────────────────────────────────────────
  // Jika data no_hp pada master_warga kosong, kader dapat melengkapinya secara manual
  // menggunakan Textbox dengan validasi regex numerik ^[0-9]+$, max 15 digit.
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
      setNoHpError("No. HP hanya boleh berisi karakter angka.");
    } else if (val.length > 15) {
      setNoHpError("Panjang nomor HP maksimal 15 digit.");
    } else {
      setNoHpError("");
    }
  }

  // ─── Section 1 State: Waktu ke Posyandu ─────────────────────────────────────
  // Format tampilan/input tanggal: tanggal/bulan/tahun (DD/MM/YYYY).
  // Default nilai tanggal: hari ini (today).
  // Nilai maksimum: hari ini (tidak boleh di masa depan).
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

  // ─── Section 2 State: Indikator Kemampuan & Gejala ──────────────────────────
  // 1. Indikator Kemampuan/Fungsional (single-select: Ya | Tidak)
  const [orientasiWaktuTempat, setOrientasiWaktuTempat] =
    useState<IndikatorKemampuanOption | null>(
      () => (draftAnswers?.orientasi_waktu_tempat as IndikatorKemampuanOption) ?? null
    );
  const [mengulangKetigaKata, setMengulangKetigaKata] =
    useState<IndikatorKemampuanOption | null>(
      () => (draftAnswers?.mengulang_ketiga_kata as IndikatorKemampuanOption) ?? null
    );
  const [tesBerdiriKursi, setTesBerdiriKursi] =
    useState<IndikatorKemampuanOption | null>(
      () => (draftAnswers?.tes_berdiri_kursi as IndikatorKemampuanOption) ?? null
    );
  const [tesMelihat, setTesMelihat] =
    useState<IndikatorKemampuanOption | null>(
      () => (draftAnswers?.tes_melihat as IndikatorKemampuanOption) ?? null
    );

  // 2. Indikator Gejala & Risiko (single-select: Ya | Tidak / Tes Bisik: Ya | Tidak | Tidak Dapat Dilakukan)
  const [bbBerkurang3kg, setBbBerkurang3kg] =
    useState<IndikatorGejalaOption | null>(
      () => (draftAnswers?.bb_berkurang_3kg as IndikatorGejalaOption) ?? null
    );
  const [hilangNafsuMakan, setHilangNafsuMakan] =
    useState<IndikatorGejalaOption | null>(
      () => (draftAnswers?.hilang_nafsu_makan as IndikatorGejalaOption) ?? null
    );
  const [lilaKurang21cm, setLilaKurang21cm] =
    useState<IndikatorGejalaOption | null>(
      () => (draftAnswers?.lila_kurang_21cm as IndikatorGejalaOption) ?? null
    );
  const [masalahPadaMata, setMasalahPadaMata] =
    useState<IndikatorGejalaOption | null>(
      () => (draftAnswers?.masalah_pada_mata as IndikatorGejalaOption) ?? null
    );
  const [gangguanPendengaranTesBisik, setGangguanPendengaranTesBisik] =
    useState<TesBisikOption | null>(
      () => (draftAnswers?.gangguan_pendengaran_tes_bisik as TesBisikOption) ?? null
    );
  const [perasaanSedihTertekan, setPerasaanSedihTertekan] =
    useState<IndikatorGejalaOption | null>(
      () => (draftAnswers?.perasaan_sedih_tertekan as IndikatorGejalaOption) ?? null
    );
  const [sedikitMinatKesenangan, setSedikitMinatKesenangan] =
    useState<IndikatorGejalaOption | null>(
      () => (draftAnswers?.sedikit_minat_kesenangan as IndikatorGejalaOption) ?? null
    );

  // Evaluasi status indikator rujuk Section 2
  const isWajibRujuk = evaluasiIndikatorSection2Skilas({
    orientasi_waktu_tempat: orientasiWaktuTempat,
    mengulang_ketiga_kata: mengulangKetigaKata,
    tes_berdiri_kursi: tesBerdiriKursi,
    tes_melihat: tesMelihat,
    bb_berkurang_3kg: bbBerkurang3kg,
    hilang_nafsu_makan: hilangNafsuMakan,
    lila_kurang_21cm: lilaKurang21cm,
    masalah_pada_mata: masalahPadaMata,
    gangguan_pendengaran_tes_bisik: gangguanPendengaranTesBisik,
    perasaan_sedih_tertekan: perasaanSedihTertekan,
    sedikit_minat_kesenangan: sedikitMinatKesenangan,
  });

  // ─── Section 3 State: Edukasi dan Rujuk ──────────────────────────────────────
  const [edukasi, setEdukasi] = useState<EdukasiRujukSkilasOption | null>(
    () => (draftAnswers?.edukasi as EdukasiRujukSkilasOption) ?? null
  );
  const [keteranganEdukasi, setKeteranganEdukasi] = useState<string>(
    () => (typeof draftAnswers?.keterangan_edukasi === "string" ? draftAnswers.keterangan_edukasi : "")
  );

  const [rujuk, setRujuk] = useState<EdukasiRujukSkilasOption | null>(
    () => (draftAnswers?.rujuk as EdukasiRujukSkilasOption) ?? null
  );
  const [keteranganRujuk, setKeteranganRujuk] = useState<string>(
    () => (typeof draftAnswers?.keterangan_rujuk === "string" ? draftAnswers.keterangan_rujuk : "")
  );

  // ─── Sinkronisasi Payload ke Parent (queue-screening-gate) ─────────────────
  useEffect(() => {
    if (!onPayloadChange) return;

    const answers: Record<string, unknown> = {
      // Snapshot usia statis di payload_jawaban (§Identitas – Usia)
      usia,
      no_hp: noHpDraft || null,
      // Section 1
      waktu_ke_posyandu: waktuKePosyandu,
      // Section 2: Indikator Kemampuan/Fungsional
      orientasi_waktu_tempat: orientasiWaktuTempat,
      mengulang_ketiga_kata: mengulangKetigaKata,
      tes_berdiri_kursi: tesBerdiriKursi,
      tes_melihat: tesMelihat,
      // Section 2: Indikator Gejala & Risiko
      bb_berkurang_3kg: bbBerkurang3kg,
      hilang_nafsu_makan: hilangNafsuMakan,
      lila_kurang_21cm: lilaKurang21cm,
      masalah_pada_mata: masalahPadaMata,
      gangguan_pendengaran_tes_bisik: gangguanPendengaranTesBisik,
      perasaan_sedih_tertekan: perasaanSedihTertekan,
      sedikit_minat_kesenangan: sedikitMinatKesenangan,
      // Section 2: Evaluasi Bisnis
      is_wajib_rujuk: isWajibRujuk,
      // Section 3
      edukasi,
      keterangan_edukasi: keteranganEdukasi,
      rujuk,
      keterangan_rujuk: keteranganRujuk,
    };

    const errors: string[] = [];
    if (noHpError) {
      errors.push(noHpError);
    }
    if (!waktuKePosyandu) {
      errors.push("Waktu ke Posyandu wajib diisi.");
    } else {
      const todayEnd = new Date();
      todayEnd.setHours(23, 59, 59, 999);
      if (new Date(waktuKePosyandu) > todayEnd) {
        errors.push("Tanggal maksimum yang diperbolehkan adalah tanggal hari ini.");
      }
    }

    // Validasi kelengkapan seluruh 11 indikator Section 2
    const allIndicatorsAnswered =
      orientasiWaktuTempat !== null &&
      mengulangKetigaKata !== null &&
      tesBerdiriKursi !== null &&
      tesMelihat !== null &&
      bbBerkurang3kg !== null &&
      hilangNafsuMakan !== null &&
      lilaKurang21cm !== null &&
      masalahPadaMata !== null &&
      gangguanPendengaranTesBisik !== null &&
      perasaanSedihTertekan !== null &&
      sedikitMinatKesenangan !== null;

    if (!allIndicatorsAnswered) {
      errors.push("Seluruh indikator pada Section 2 wajib dijawab.");
    }

    // Validasi Section 3
    if (!edukasi) {
      errors.push("Pilihan Edukasi pada Section 3 wajib dipilih.");
    } else {
      if (edukasi === "Ya" && !keteranganEdukasi.trim()) {
        errors.push("Tulis edukasi yang diberikan wajib diisi.");
      }
      if (edukasi === "Tidak" && !keteranganEdukasi.trim()) {
        errors.push("Tulis alasan mengapa tidak diberikan edukasi wajib diisi.");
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
    waktuKePosyandu,
    orientasiWaktuTempat,
    mengulangKetigaKata,
    tesBerdiriKursi,
    tesMelihat,
    bbBerkurang3kg,
    hilangNafsuMakan,
    lilaKurang21cm,
    masalahPadaMata,
    gangguanPendengaranTesBisik,
    perasaanSedihTertekan,
    sedikitMinatKesenangan,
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
       * (K3_Skilas.md §Identitas)
       * ================================================================ */}
      <FormSection title="Identitas">
        <FormField>
          <div className="grid gap-3 md:grid-cols-2">
            <AutoFillLockedField
              id="identitas-skilas-nama"
              label="Nama"
              value={nama || "-"}
            />
            <AutoFillLockedField
              id="identitas-skilas-jenis-kelamin"
              label="Jenis Kelamin"
              value={formatJenisKelamin(jenisKelamin)}
            />
            <AutoFillLockedField
              id="identitas-skilas-nik"
              label="NIK"
              value={nik || "-"}
            />
            <AutoFillLockedField
              id="identitas-skilas-tanggal-lahir"
              label="Tanggal Lahir"
              value={formatTanggalDisplay(tanggalLahir)}
            />
            <AutoFillLockedField
              id="identitas-skilas-usia"
              label="Usia"
              value={typeof usia === "number" ? `${usia} tahun` : "-"}
            />
            <AutoFillLockedField
              id="identitas-skilas-status-pernikahan"
              label="Status Pernikahan"
              value={formatStatusPernikahan(statusPernikahan)}
            />
            <AutoFillLockedField
              id="identitas-skilas-rt-rw"
              label="RT/RW"
              value={rtRw || "-"}
            />

            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
              No. HP
              <Input
                id="identitas-skilas-no-hp"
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

        {/* Hidden inputs untuk keperluan snapshot nilai usia dan draft no_hp */}
        {typeof usia === "number" ? (
          <input type="hidden" name="usia_snapshot" value={usia} />
        ) : null}
        <input type="hidden" name="no_hp" value={noHpDraft} />
      </FormSection>

      {/* ================================================================
       * Section 1: Waktu ke Posyandu
       * (K3_Skilas.md §Section 1)
       * ================================================================ */}
      <FormSection title="Section 1">
        <FormField>
          <div className="grid gap-1.5 w-full text-sm font-medium text-foreground">
            <div className="flex items-center justify-between gap-3 w-full">
              <label htmlFor="skilas-waktu-ke-posyandu">
                1. Waktu ke Posyandu
              </label>
              <Badge data-badge="auto-fill" variant="info" className="text-[10px] font-bold text-black">
                Terisi Otomatis
              </Badge>
            </div>
            <div className="max-w-xs space-y-1.5">
              <DatepickerDMY
                id="skilas-waktu-ke-posyandu"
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
                <p role="alert" className="text-xs font-medium text-destructive">
                  {tanggalError}
                </p>
              ) : null}
            </div>
          </div>
        </FormField>
      </FormSection>

      {/* ================================================================
       * Section 2: Indikator Skrining SKILAS
       * (K3_Skilas.md §Section 2)
       * ================================================================ */}
      <FormSection title="Section 2">
        {/* Helper Text & Titik Indikator Otomatis */}
        <FormField>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3">
            <HelperText>
              Jika ditemukan 1 indikator bermasalah, maka sasaran wajib dirujuk.
            </HelperText>
            <div data-referral-indicator="skilas" className="flex items-center gap-2 shrink-0">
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

        {/* Daftar Indikator Skrining SKILAS (1 s.d. 11) */}
        <div className="space-y-4">
          {/* 1. Orientasi waktu dan tempat */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                1. Orientasi waktu dan tempat
              </span>
              <ChoiceChipGroup label="Orientasi waktu dan tempat">
                {INDIKATOR_KEMAMPUAN_OPTIONS.map((opt) => (
                  <ChoiceChip
                    key={opt}
                    selected={orientasiWaktuTempat === opt}
                    onToggle={() =>
                      setOrientasiWaktuTempat((prev) =>
                        prev === opt ? null : opt
                      )
                    }
                  >
                    {opt}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/* 2. Mengulang ketiga kata */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                2. Mengulang ketiga kata
              </span>
              <ChoiceChipGroup label="Mengulang ketiga kata">
                {INDIKATOR_KEMAMPUAN_OPTIONS.map((opt) => (
                  <ChoiceChip
                    key={opt}
                    selected={mengulangKetigaKata === opt}
                    onToggle={() =>
                      setMengulangKetigaKata((prev) =>
                        prev === opt ? null : opt
                      )
                    }
                  >
                    {opt}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/* 3. Tes Berdiri dari Kursi */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                3. Tes Berdiri dari Kursi
              </span>
              <ChoiceChipGroup label="Tes Berdiri dari Kursi">
                {INDIKATOR_KEMAMPUAN_OPTIONS.map((opt) => (
                  <ChoiceChip
                    key={opt}
                    selected={tesBerdiriKursi === opt}
                    onToggle={() =>
                      setTesBerdiriKursi((prev) =>
                        prev === opt ? null : opt
                      )
                    }
                  >
                    {opt}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/* 4. BB berkurang >3kg */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                4. BB berkurang &gt;3kg dalam 3 bulan terakhir atau pakaian jadi lebih longgar
              </span>
              <ChoiceChipGroup label="BB berkurang >3kg">
                {INDIKATOR_GEJALA_OPTIONS.map((opt) => (
                  <ChoiceChip
                    key={opt}
                    selected={bbBerkurang3kg === opt}
                    onToggle={() =>
                      setBbBerkurang3kg((prev) => (prev === opt ? null : opt))
                    }
                  >
                    {opt}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/* 5. Hilang nafsu makan/kesulitan makan */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                5. Hilang nafsu makan/kesulitan makan
              </span>
              <ChoiceChipGroup label="Hilang nafsu makan/kesulitan makan">
                {INDIKATOR_GEJALA_OPTIONS.map((opt) => (
                  <ChoiceChip
                    key={opt}
                    selected={hilangNafsuMakan === opt}
                    onToggle={() =>
                      setHilangNafsuMakan((prev) =>
                        prev === opt ? null : opt
                      )
                    }
                  >
                    {opt}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/* 6. LiLA < 21 cm */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                6. LiLA &lt; 21 cm
              </span>
              <ChoiceChipGroup label="LiLA < 21 cm">
                {INDIKATOR_GEJALA_OPTIONS.map((opt) => (
                  <ChoiceChip
                    key={opt}
                    selected={lilaKurang21cm === opt}
                    onToggle={() =>
                      setLilaKurang21cm((prev) => (prev === opt ? null : opt))
                    }
                  >
                    {opt}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/* 7. Masalah pada mata */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                7. Masalah pada mata (sulit lihat jauh, membaca, penyakit mata, sedang dalam pengobatan Hipertensi/diabetes)
              </span>
              <ChoiceChipGroup label="Masalah pada mata">
                {INDIKATOR_GEJALA_OPTIONS.map((opt) => (
                  <ChoiceChip
                    key={opt}
                    selected={masalahPadaMata === opt}
                    onToggle={() =>
                      setMasalahPadaMata((prev) => (prev === opt ? null : opt))
                    }
                  >
                    {opt}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/* 8. Tes Melihat */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                8. Tes Melihat
              </span>
              <ChoiceChipGroup label="Tes Melihat">
                {INDIKATOR_KEMAMPUAN_OPTIONS.map((opt) => (
                  <ChoiceChip
                    key={opt}
                    selected={tesMelihat === opt}
                    onToggle={() =>
                      setTesMelihat((prev) => (prev === opt ? null : opt))
                    }
                  >
                    {opt}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/* 9. Gangguan pendengaran, TES BISIK */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                9. Gangguan pendengaran, TES BISIK
              </span>
              <ChoiceChipGroup label="Gangguan pendengaran, TES BISIK">
                {TES_BISIK_OPTIONS.map((opt) => (
                  <ChoiceChip
                    key={opt}
                    selected={gangguanPendengaranTesBisik === opt}
                    onToggle={() =>
                      setGangguanPendengaranTesBisik((prev) =>
                        prev === opt ? null : opt
                      )
                    }
                  >
                    {opt}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
              <HelperText>
                Catatan: Pilihan &quot;Tidak Dapat Dilakukan&quot; bersifat netral/diabaikan dan tidak memicu status Wajib Rujuk.
              </HelperText>
            </div>
          </FormField>

          {/* 10. Perasaan sedih, tertekan, atau putus asa */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                10. Perasaan sedih, tertekan, atau putus asa
              </span>
              <ChoiceChipGroup label="Perasaan sedih, tertekan, atau putus asa">
                {INDIKATOR_GEJALA_OPTIONS.map((opt) => (
                  <ChoiceChip
                    key={opt}
                    selected={perasaanSedihTertekan === opt}
                    onToggle={() =>
                      setPerasaanSedihTertekan((prev) =>
                        prev === opt ? null : opt
                      )
                    }
                  >
                    {opt}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>

          {/* 11. Sedikit minat atau kesenangan dalam melakukan sesuatu */}
          <FormField>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium text-foreground">
                11. Sedikit minat atau kesenangan dalam melakukan sesuatu
              </span>
              <ChoiceChipGroup label="Sedikit minat atau kesenangan dalam melakukan sesuatu">
                {INDIKATOR_GEJALA_OPTIONS.map((opt) => (
                  <ChoiceChip
                    key={opt}
                    selected={sedikitMinatKesenangan === opt}
                    onToggle={() =>
                      setSedikitMinatKesenangan((prev) =>
                        prev === opt ? null : opt
                      )
                    }
                  >
                    {opt}
                  </ChoiceChip>
                ))}
              </ChoiceChipGroup>
            </div>
          </FormField>
        </div>
      </FormSection>

      {/* ================================================================
       * Section 3: Edukasi dan Rujuk
       * (K3_Skilas.md §Section 3)
       * ================================================================ */}
      <FormSection title="Section 3">
        {/* 1. Edukasi */}
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Edukasi
            </span>
            <ChoiceChipGroup label="Edukasi">
              {EDUKASI_RUJUK_SKILAS_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={edukasi === opt}
                  onToggle={() => {
                    setEdukasi((prev) => {
                      if (prev === opt) {
                        setKeteranganEdukasi("");
                        return null;
                      }
                      setKeteranganEdukasi("");
                      return opt;
                    });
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
                id="skilas-s3-edukasi-ya"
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
                id="skilas-s3-edukasi-tidak"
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
              {EDUKASI_RUJUK_SKILAS_OPTIONS.map((opt) => (
                <ChoiceChip
                  key={opt}
                  selected={rujuk === opt}
                  onToggle={() => {
                    setRujuk((prev) => {
                      if (prev === opt) {
                        setKeteranganRujuk("");
                        return null;
                      }
                      setKeteranganRujuk("");
                      return opt;
                    });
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
                id="skilas-s3-rujuk-ya"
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
                id="skilas-s3-rujuk-tidak"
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
