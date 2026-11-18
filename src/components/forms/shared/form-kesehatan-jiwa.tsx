"use client";

import { useEffect, useState } from "react";

import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import { Badge } from "@/components/ui/badge";
import { FormField, FormSection } from "@/components/ui/form-section";
import { Input } from "@/components/ui/input";
import { ChoiceChip, ChoiceChipGroup } from "@/components/ui/choice-chip";
import { Textarea } from "@/components/ui/textarea";
import { HelperText } from "@/components/ui/helper-text";
import { cn, formatJenisKelamin, formatStatusPernikahan, getTodayJakartaDateString } from "@/lib/utils";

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

export interface FormKesehatanJiwaProps {
  /**
   * Nama warga dari master_warga.
   * Ditarik otomatis dari Tabel Master Warga (read-only).
   * (K3_Kesehatan_Jiwa.md §Identitas – Nama)
   */
  nama?: string;

  /**
   * Jenis kelamin dari master_warga.
   * Ditarik otomatis dari Tabel Master Warga (read-only).
   * (K3_Kesehatan_Jiwa.md §Identitas – Jenis Kelamin)
   */
  jenisKelamin?: string;

  /**
   * NIK warga dari master_warga.
   * Ditarik otomatis dari Tabel Master Warga (read-only).
   * (K3_Kesehatan_Jiwa.md §Identitas – NIK)
   */
  nik?: string;

  /**
   * Tanggal lahir dari master_warga.
   * Ditarik otomatis dari Tabel Master Warga (read-only). Format tanggal/bulan/tahun.
   * (K3_Kesehatan_Jiwa.md §Identitas – Tanggal Lahir)
   */
  tanggalLahir?: string;

  /**
   * Usia dari master_warga.
   * Ditarik otomatis dari tabel master_warga.
   * Nilai usia wajib dikunci (snapshotted).
   * Pada saat tombol “Simpan” ditekan, nilai usia wajib disimpan sebagai data statis
   * (hardcoded value) di dalam field JSONB payload_jawaban pada tabel hasil_skrining.
   * Nilai usia yang telah tersimpan pada hasil skrining historis tidak boleh ikut berubah
   * atau ter-update ketika usia warga bertambah secara dinamis di tabel master_warga.
   * (K3_Kesehatan_Jiwa.md §Identitas – Usia)
   */
  usia?: number;

  /**
   * Status pernikahan dari master_warga.
   * Ditarik otomatis dari Tabel Master Warga (read-only).
   * (K3_Kesehatan_Jiwa.md §Identitas – Status Pernikahan)
   */
  statusPernikahan?: string | null;

  /**
   * RT/RW dari master_warga.
   * Ditarik otomatis dari Tabel Master Warga (read-only).
   * (K3_Kesehatan_Jiwa.md §Identitas – RT/RW)
   */
  rtRw?: string;

  /**
   * No. HP dari master_warga.
   * Ditarik otomatis dari tabel master_warga.
   * Jika data no_hp pada tabel master_warga kosong, kader dapat melengkapinya
   * secara manual melalui Textbox pada saat skrining.
   * Input text form wajib menggunakan validasi regex numerik ^[0-9]+$.
   * Validasi Zod dikonfigurasi dengan modifier opsional/nullable (.optional().or(z.literal(''))).
   * Input diperlakukan sebagai text/string (bukan numeric) agar angka nol di depan tidak hilang.
   * Panjang maksimal 15 digit.
   * (K3_Kesehatan_Jiwa.md §Identitas – No. HP)
   */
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
 * Form Skrining K3 - Kesehatan Jiwa
 * Dokumen Sumber: _Global/K3_Kesehatan_Jiwa.md
 * Scope Fase Ini: FORM SKRINING K3 - KESEHATAN JIWA › Identitas
 */
export function FormKesehatanJiwa({
  nama = "",
  jenisKelamin = "",
  nik = "",
  tanggalLahir = "",
  usia,
  statusPernikahan = null,
  rtRw = "",
  noHp: initialNoHp = null,
  draftAnswers,
  onPayloadChange,
}: Readonly<FormKesehatanJiwaProps>) {
  // Field No. HP dapat diedit hanya jika nilainya kosong/null di master_warga
  const isNoHpEditable = !initialNoHp;
  const [noHpDraft, setNoHpDraft] = useState<string>(
    () => (typeof draftAnswers?.no_hp === "string" ? draftAnswers.no_hp : initialNoHp ?? "")
  );
  const [noHpError, setNoHpError] = useState<string>("");

  function handleNoHpChange(val: string) {
    setNoHpDraft(val);
    if (val === "") {
      // Dibiarkan kosong — opsional/nullable, tidak memblokir submit
      setNoHpError("");
    } else if (!/^[0-9]+$/.test(val)) {
      setNoHpError("No. HP hanya boleh berisi angka (0-9).");
    } else if (val.length > 15) {
      setNoHpError("Panjang No. HP maksimal 15 digit.");
    } else {
      setNoHpError("");
    }
  }

  // --- Section 1 State ---
  const todayISO = getTodayJakartaDateString();
  const [waktuKePosyandu, setWaktuKePosyandu] = useState<string>(
    () => (typeof draftAnswers?.waktu_ke_posyandu === "string" ? draftAnswers.waktu_ke_posyandu : todayISO)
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

  // --- Section 2 State ---
  const section2Questions = [
    "Apakah Anda sering merasa sakit kepala?",
    "Apakah Anda kehilangan nafsu makan?",
    "Apakah tidur Anda tidak nyenyak?",
    "Apakah Anda mudah merasa takut?",
    "Apakah Anda mengalami gangguan pencernaan?",
    "Apakah Anda merasa sulit berpikir jernih?",
    "Apakah Anda merasa tidak bahagia?",
    "Apakah Anda lebih sering menangis?",
    "Apakah Anda merasa sulit untuk menikmati aktivitas sehari-hari?",
    "Apakah Anda mengalami kesulitan untuk mengambil keputusan?",
    "Apakah aktivitas/tugas sehari-hari Anda terbengkalai?",
    "Apakah Anda merasa tidak mampu berperan dalam kehidupan ini?",
    "Apakah Anda kehilangan minat terhadap banyak hal?",
    "Apakah Anda merasa tidak berharga?",
    "Apakah Anda mempunyai Pikiran Mengakhiri Hidup?",
    "Apakah Anda merasa lelah sepanjang waktu?",
    "Apakah Anda merasa tidak enak di perut?",
    "Apakah Anda mudah lelah?",
  ];

  const [qAnswers, setQAnswers] = useState<Record<string, number>>(() => {
    if (draftAnswers?.jawaban_pertanyaan && typeof draftAnswers.jawaban_pertanyaan === "object") {
      return draftAnswers.jawaban_pertanyaan as Record<string, number>;
    }
    const result: Record<string, number> = {};
    for (let i = 1; i <= 18; i++) {
      const key = `q${i}`;
      if (typeof draftAnswers?.[key] === "number") {
        result[key] = draftAnswers[key] as number;
      }
    }
    return result;
  });

  const totalYa = Object.values(qAnswers).reduce(
    (acc, val) => acc + (val === 1 ? 1 : 0),
    0
  );
  // q15 index is 14 (1-based index 15)
  const isPikiranMengakhiriHidup = qAnswers["q15"] === 1;

  const isWajibRujuk = totalYa >= 6 || isPikiranMengakhiriHidup;

  let labelSkor = `<=5`;
  if (totalYa >= 6) {
    labelSkor = `>=6`;
  } else if (isPikiranMengakhiriHidup) {
    labelSkor = `<=5 (Kritis)`;
  }

  // --- Section 3 State ---
  const [edukasi, setEdukasi] = useState<string | null>(
    () => (draftAnswers?.edukasi as string) ?? null
  );
  const [edukasiDiberikan, setEdukasiDiberikan] = useState(
    () => (typeof draftAnswers?.edukasi_diberikan === "string" ? draftAnswers.edukasi_diberikan : (typeof draftAnswers?.keterangan_edukasi === "string" && draftAnswers.edukasi === "Ya" ? draftAnswers.keterangan_edukasi : ""))
  );
  const [alasanEdukasi, setAlasanEdukasi] = useState(
    () => (typeof draftAnswers?.alasan_edukasi_tidak_diberikan === "string" ? draftAnswers.alasan_edukasi_tidak_diberikan : (typeof draftAnswers?.keterangan_edukasi === "string" && draftAnswers.edukasi === "Tidak" ? draftAnswers.keterangan_edukasi : ""))
  );

  const [rujuk, setRujuk] = useState<string | null>(
    () => (draftAnswers?.rujuk as string) ?? null
  );
  const [rujukanDiberikan, setRujukanDiberikan] = useState(
    () => (typeof draftAnswers?.rujukan_diberikan === "string" ? draftAnswers.rujukan_diberikan : (typeof draftAnswers?.keterangan_rujuk === "string" && draftAnswers.rujuk === "Ya" ? draftAnswers.keterangan_rujuk : ""))
  );
  const [alasanRujukan, setAlasanRujukan] = useState(
    () => (typeof draftAnswers?.alasan_rujukan_tidak_diberikan === "string" ? draftAnswers.alasan_rujukan_tidak_diberikan : (typeof draftAnswers?.keterangan_rujuk === "string" && draftAnswers.rujuk === "Tidak" ? draftAnswers.keterangan_rujuk : ""))
  );

  useEffect(() => {
    const answers: Record<string, unknown> = {
      usia,
      no_hp: noHpDraft || null,
      waktu_ke_posyandu: waktuKePosyandu,
      ...qAnswers,
      jawaban_pertanyaan: qAnswers,
      skor: totalYa,
      label_skor: labelSkor,
      edukasi,
      edukasi_diberikan: edukasi === "Ya" ? edukasiDiberikan : undefined,
      alasan_edukasi_tidak_diberikan: edukasi === "Tidak" ? alasanEdukasi : undefined,
      keterangan_edukasi: edukasi === "Ya" ? edukasiDiberikan : (edukasi === "Tidak" ? alasanEdukasi : null),
      rujuk,
      rujukan_diberikan: rujuk === "Ya" ? rujukanDiberikan : undefined,
      alasan_rujukan_tidak_diberikan: rujuk === "Tidak" ? alasanRujukan : undefined,
      keterangan_rujuk: rujuk === "Ya" ? rujukanDiberikan : (rujuk === "Tidak" ? alasanRujukan : null),
    };

    const errors: string[] = [];
    if (!waktuKePosyandu) errors.push("Waktu ke Posyandu wajib diisi.");
    if (tanggalError) errors.push(tanggalError);
    if (noHpError) errors.push(noHpError);

    // Validasi kelengkapan seluruh 18 pertanyaan Section 2
    if (Object.keys(qAnswers).length < 18) {
      errors.push("Seluruh pertanyaan pada Section 2 wajib dijawab.");
    }

    // Validasi Section 3: Edukasi & Rujuk
    if (!edukasi) {
      errors.push("Pilihan edukasi wajib diisi.");
    } else if (edukasi === "Ya" && !edukasiDiberikan.trim()) {
      errors.push("Edukasi yang diberikan wajib diisi.");
    } else if (edukasi === "Tidak" && !alasanEdukasi.trim()) {
      errors.push("Alasan mengapa tidak diberikan edukasi wajib diisi.");
    }

    if (!rujuk) {
      errors.push("Pilihan rujuk wajib diisi.");
    } else if (rujuk === "Ya" && !rujukanDiberikan.trim()) {
      errors.push("Tulis rujukan yang diberikan wajib diisi.");
    }

    onPayloadChange?.({
      answers,
      kesimpulanRujukan: isWajibRujuk,
      indikatorTbcPositif: false,
      isValid: errors.length === 0,
      errors,
    });
  }, [
    usia, noHpDraft, noHpError, waktuKePosyandu, tanggalError, qAnswers, totalYa, labelSkor,
    edukasi, edukasiDiberikan, alasanEdukasi, rujuk, rujukanDiberikan, alasanRujukan,
    isWajibRujuk, onPayloadChange,
  ]);

  return (
    <div className="space-y-6">
      <FormSection title="Identitas">
        <FormField>
          <div className="grid gap-3 md:grid-cols-2">
            <AutoFillLockedField
              id="identitas-kj-nama"
              label="Nama"
              value={nama || "-"}
            />
            <AutoFillLockedField
              id="identitas-kj-jenis-kelamin"
              label="Jenis Kelamin"
              value={formatJenisKelamin(jenisKelamin)}
            />
            <AutoFillLockedField
              id="identitas-kj-nik"
              label="NIK"
              value={nik || "-"}
            />
            <AutoFillLockedField
              id="identitas-kj-tanggal-lahir"
              label="Tanggal Lahir"
              value={formatTanggalDisplay(tanggalLahir)}
            />
            <AutoFillLockedField
              id="identitas-kj-usia"
              label="Usia"
              value={typeof usia === "number" ? `${usia} tahun` : "-"}
            />
            <AutoFillLockedField
              id="identitas-kj-status-pernikahan"
              label="Status Pernikahan"
              value={formatStatusPernikahan(statusPernikahan)}
            />
            <AutoFillLockedField
              id="identitas-kj-rt-rw"
              label="RT/RW"
              value={rtRw || "-"}
            />

            <label className="grid gap-1.5 text-sm font-semibold text-foreground">
              No. HP
              <Input
                id="identitas-kj-no-hp"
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

      <FormSection title="Section 1">
        <FormField>
          <div className="grid gap-1.5 w-full text-sm font-medium text-foreground">
            <div className="flex items-center justify-between gap-3 w-full">
              <label htmlFor="waktu_ke_posyandu_kj">
                1. Waktu ke Posyandu
              </label>
              <Badge data-badge="auto-fill" variant="info" className="text-[10px] font-bold text-black">
                Terisi Otomatis
              </Badge>
            </div>
            <div className="max-w-xs space-y-1.5">
              <DatepickerDMY
                id="waktu_ke_posyandu_kj"
                disabled
                max={todayISO}
                value={waktuKePosyandu}
                onChange={handleTanggalChange}
                hasError={Boolean(tanggalError)}
                placeholder="Pilih tanggal kunjungan..."
                ariaLabel="Waktu ke Posyandu (tanggal/bulan/tahun)"
              />
              <p className="text-xs text-muted-foreground font-normal">
                Terisi otomatis dengan tanggal hari ini
              </p>
              {tanggalError ? (
                <p role="alert" className="text-xs text-destructive font-normal">
                  {tanggalError}
                </p>
              ) : null}
            </div>
          </div>
        </FormField>
      </FormSection>

      <FormSection title="Section 2">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md bg-muted p-3 mb-6">
          <div className="space-y-1">
            <HelperText>
              Petunjuk : Tanyakan kepada sasaran mengenai keluhan atau masalah yang
              mereka rasakan selama 30 hari terakhir. Berikan nilai 1 jika jawaban
              sasaran &apos;Ya&apos;, atau 0 jika &apos;Tidak&apos;. Jika ragu, pilih yang paling
              sesuai. Pastikan Kader memberitahu sasaran bahwa semua jawaban
              bersifat rahasia dan tujuannya semata-mata untuk membantu mereka.
            </HelperText>

            <HelperText className="text-destructive font-medium">
              Jika jawaban Ya &gt;= 6 atau (Pikiran Mengakhiri Hidup= Ya), maka
              sasaran wajib rujuk.
            </HelperText>
          </div>

          <div data-referral-indicator="kesehatan-jiwa" className="flex items-center gap-2 shrink-0">
            <div
              className={cn(
                "size-3 shrink-0 rounded-full",
                isWajibRujuk ? "bg-red-500" : "bg-green-500"
              )}
            />
            <span className="text-xs font-bold text-foreground">
              {isWajibRujuk ? "Wajib Rujuk!" : "Tidak Wajib Rujuk"}
            </span>
          </div>
        </div>

        <div className="space-y-6">
          {section2Questions.map((q, idx) => {
            const qKey = `q${idx + 1}`;
            return (
              <FormField key={qKey}>
                <label className="text-sm font-medium text-foreground mb-2 block">
                  {idx + 1}. {q}
                </label>
                <ChoiceChipGroup>
                  <ChoiceChip
                    selected={qAnswers[qKey] === 0}
                    onToggle={() =>
                      setQAnswers((prev) => {
                        if (prev[qKey] === 0) {
                          const next = { ...prev };
                          delete next[qKey];
                          return next;
                        }
                        return { ...prev, [qKey]: 0 };
                      })
                    }
                  >
                    Tidak = 0
                  </ChoiceChip>
                  <ChoiceChip
                    selected={qAnswers[qKey] === 1}
                    onToggle={() =>
                      setQAnswers((prev) => {
                        if (prev[qKey] === 1) {
                          const next = { ...prev };
                          delete next[qKey];
                          return next;
                        }
                        return { ...prev, [qKey]: 1 };
                      })
                    }
                  >
                    Ya = 1
                  </ChoiceChip>
                </ChoiceChipGroup>
                {/* Hidden input untuk submission */}
                {qAnswers[qKey] !== undefined && (
                  <input type="hidden" name={qKey} value={qAnswers[qKey]} />
                )}
              </FormField>
            );
          })}
        </div>

        <div className="mt-8 py-3 px-6 border-t flex items-center gap-3">
          <span className="text-sm font-semibold">
            Skor Pemeriksaan Kesehatan Jiwa:
          </span>
          <span
            className={cn(
              "text-lg font-bold",
              isWajibRujuk ? "text-destructive" : "text-primary"
            )}
          >
            {labelSkor}
          </span>
        </div>
      </FormSection>

      <FormSection title="Section 3">
        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              1. Edukasi
            </span>
            <ChoiceChipGroup label="Edukasi">
              <ChoiceChip
                selected={edukasi === "Ya"}
                onToggle={() => {
                  setEdukasi((prev) => {
                    if (prev === "Ya") {
                      setEdukasiDiberikan("");
                      return null;
                    }
                    setEdukasiDiberikan("");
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
                    if (prev === "Tidak") {
                      setAlasanEdukasi("");
                      return null;
                    }
                    setAlasanEdukasi("");
                    return "Tidak";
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
                id="field-edukasi-diberikan"
                placeholder="Tulis edukasi yang diberikan..."
                rows={3}
                value={edukasiDiberikan}
                onChange={(e) => setEdukasiDiberikan(e.target.value)}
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
                id="field-alasan-edukasi"
                placeholder="Tulis alasan mengapa tidak diberikan edukasi..."
                rows={3}
                value={alasanEdukasi}
                onChange={(e) => setAlasanEdukasi(e.target.value)}
              />
              <HelperText>Tulis alasan mengapa tidak diberikan edukasi</HelperText>
            </label>
          </FormField>
        )}

        {edukasi && <input type="hidden" name="edukasi" value={edukasi} />}
        {edukasi === "Ya" && (
          <input
            type="hidden"
            name="edukasi_diberikan"
            value={edukasiDiberikan}
          />
        )}
        {edukasi === "Tidak" && (
          <input
            type="hidden"
            name="alasan_edukasi_tidak_diberikan"
            value={alasanEdukasi}
          />
        )}

        <FormField>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-foreground">
              2. Rujuk
            </span>
            <ChoiceChipGroup label="Rujuk">
              <ChoiceChip
                selected={rujuk === "Ya"}
                onToggle={() => {
                  setRujuk((prev) => {
                    if (prev === "Ya") {
                      setRujukanDiberikan("");
                      return null;
                    }
                    setRujukanDiberikan("");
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
                    if (prev === "Tidak") {
                      setAlasanRujukan("");
                      return null;
                    }
                    setAlasanRujukan("");
                    return "Tidak";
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
                id="field-rujukan-diberikan"
                placeholder="Tulis rujukan yang diberikan..."
                rows={3}
                value={rujukanDiberikan}
                onChange={(e) => setRujukanDiberikan(e.target.value)}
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
                id="field-alasan-rujukan"
                placeholder="Alasan/Keterangan (opsional)..."
                rows={3}
                value={alasanRujukan}
                onChange={(e) => setAlasanRujukan(e.target.value)}
              />
              <HelperText>Alasan/Keterangan (opsional)</HelperText>
            </label>
          </FormField>
        )}

        {rujuk && <input type="hidden" name="rujuk" value={rujuk} />}
        {rujuk === "Ya" && (
          <input
            type="hidden"
            name="rujukan_diberikan"
            value={rujukanDiberikan}
          />
        )}
        {rujuk === "Tidak" && (
          <input
            type="hidden"
            name="alasan_rujukan_tidak_diberikan"
            value={alasanRujukan}
          />
        )}
      </FormSection>
    </div>
  );
}
