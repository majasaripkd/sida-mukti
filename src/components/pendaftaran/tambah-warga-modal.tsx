"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { useForm } from "react-hook-form";
import { AlertCircle, CheckCircle2, Loader2, Sparkles, UserPlus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import {
  createWargaMejaPendaftaranSchema,
  JENIS_KELAMIN_VALUES,
  STATUS_KELUARGA_VALUES,
  STATUS_PERNIKAHAN_VALUES,
  STATUS_MEDIS_VALUES,
  STATUS_KEAKTIFAN_VALUES,
  DOMISILI_VALUES,
  PESAN_NIK_SUDAH_TERDAFTAR,
  type CreateWargaMejaPendaftaranInput,
} from "@/lib/validations/schema";
import type { WargaWithDerived } from "@/server/data";
import {
  getAmbangUsia,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
} from "@/lib/fetch-client";

interface TambahWargaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onWargaCreated: (newWarga: WargaWithDerived) => void;
  aturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
}

interface FormData extends Omit<CreateWargaMejaPendaftaranInput, "nik"> {
  nik?: string;
  is_bayi_tanpa_nik: boolean;
}

interface AnggotaKeluargaLookup {
  id: number;
  nik: string;
  nama: string;
  jenis_kelamin: string;
  status_keluarga: string;
}

/**
 * Logika Smart Pre-fill Relasi Keluarga berdasarkan daftar anggota keluarga
 * dalam Nomor Kartu Keluarga (no_kk) yang sama.
 */
function hitungAutoFillRelasi(
  anggotaKeluarga: AnggotaKeluargaLookup[],
  statusKeluargaTarget?: string | null,
  jenisKelaminTarget?: string | null,
): { nama_ayah: string; nama_ibu: string; nama_pasangan: string } {
  const result = {
    nama_ayah: "",
    nama_ibu: "",
    nama_pasangan: "",
  };

  if (!statusKeluargaTarget || !anggotaKeluarga || anggotaKeluarga.length === 0) {
    return result;
  }

  const kepalaKeluargaList = anggotaKeluarga.filter(
    (m) => m.status_keluarga === "Kepala Keluarga"
  );
  const kepalaKeluargaLaki = kepalaKeluargaList.find(
    (m) => m.jenis_kelamin === "Laki-laki" || m.jenis_kelamin === "Laki-Laki"
  );
  const kepalaKeluargaPerempuan = kepalaKeluargaList.find(
    (m) => m.jenis_kelamin === "Perempuan"
  );
  const istriList = anggotaKeluarga.filter(
    (m) => m.status_keluarga === "Istri"
  );

  switch (statusKeluargaTarget) {
    case "Anak": {
      // 1. Nama Ayah: Kepala Keluarga (Laki-laki)
      if (kepalaKeluargaLaki) {
        result.nama_ayah = kepalaKeluargaLaki.nama;
      }

      // 2. Nama Ibu:
      // Kasus Poligami (> 1 Istri): JANGAN diisi otomatis (biarkan kosong)
      if (istriList.length > 1) {
        result.nama_ibu = "";
      } else if (istriList.length === 1 && istriList[0]) {
        result.nama_ibu = istriList[0].nama;
      } else if (kepalaKeluargaPerempuan) {
        // Single parent / Janda (Kepala Keluarga Perempuan)
        result.nama_ibu = kepalaKeluargaPerempuan.nama;
      }
      break;
    }

    case "Kepala Keluarga": {
      // Bagi warga berstatus Kepala Keluarga (Laki-laki): terisi dari Istri
      // Jika poligami (> 1 Istri) atau duda (0 istri): biarkan kosong
      if (
        jenisKelaminTarget === "Laki-laki" ||
        jenisKelaminTarget === "Laki-Laki" ||
        !jenisKelaminTarget
      ) {
        if (istriList.length === 1 && istriList[0]) {
          result.nama_pasangan = istriList[0].nama;
        } else {
          result.nama_pasangan = "";
        }
      }
      break;
    }

    case "Istri": {
      // Bagi warga berstatus Istri (Perempuan): terisi otomatis dari Kepala Keluarga
      // Tetap terisi meski dalam kondisi poligami
      if (kepalaKeluargaList.length > 0 && kepalaKeluargaList[0]) {
        result.nama_pasangan = kepalaKeluargaList[0].nama;
      }
      break;
    }

    case "Lainnya":
    default: {
      break;
    }
  }

  return result;
}

/**
 * Helper untuk menghitung estimasi usia secara reaktif pada UI
 * untuk menentukan eligibility Status Medis mengikuti aturan Status Usia aktif.
 */
function calculateAgeYears(dateStr: string): number | null {
  if (!dateStr) return null;
  const parts = dateStr.split("-");
  const yearStr = parts[0];
  const monthStr = parts[1];
  const dayStr = parts[2];
  if (!yearStr || !monthStr || !dayStr) return null;
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10) - 1;
  const day = parseInt(dayStr, 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;

  const birthDate = new Date(year, month, day);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age;
}

/**
 * Pop-up Form Tambah Warga Baru — Meja Pendaftaran
 *
 * Source:
 * - _Spesifik/Pendaftaran_Pendaftaran.md:
 *   - §4. Penambahan Warga Baru (§4.1, §4.2, §4.3, §4.4, §4.5)
 *   - §5. Post-Processing Setelah Warga Baru Berhasil Disimpan (§5.1, §5.2)
 * - _Global/01.md: §2.5 Form Management & Zod, §3.1 use client, §24.1 Layering
 * - _Global/02.md: §1.2–§1.19 Master Warga, §5.1–§5.5 Notifikasi, §16.6 Validasi
 * - _Global/03.md: §8.3 Standarisasi Terminologi Field UI, §18.1 Modal, §18.5 Spinner
 */
export function TambahWargaModal({
  isOpen,
  onClose,
  onWargaCreated,
  aturanStatusUsia,
}: TambahWargaModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  // Real-time debounced NIK uniqueness state (§4.5, _Global/02.md §14.3, §14.4)
  const [nikChecking, setNikChecking] = useState(false);
  const [nikError, setNikError] = useState<string | null>(null);
  const [nikValid, setNikValid] = useState(false);
  const nikTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<FormData>({
    defaultValues: {
      is_bayi_tanpa_nik: false,
      nik: "",
      nama: "",
      jenis_kelamin: "Laki-laki",
      tanggal_lahir: "",
      no_kk: "",
      status_keluarga: "Kepala Keluarga",
      status_pernikahan: "Belum Kawin",
      nama_pasangan: "",
      nama_ayah: "",
      nama_ibu: "",
      rt_rw: "",
      domisili: "Warga Asli",
      alamat: "",
      no_hp: "",
      status_medis: null,
      status_keaktifan_warga: "Aktif",
      tanggal_meninggal: "",
    },
  });

  const isBayiTanpaNik = watch("is_bayi_tanpa_nik");
  const nikValue = watch("nik");
  const jenisKelaminValue = watch("jenis_kelamin");
  const tanggalLahirValue = watch("tanggal_lahir");
  const statusKeaktifanValue = watch("status_keaktifan_warga");
  const noKkValue = watch("no_kk");
  const statusKeluargaValue = watch("status_keluarga");

  // Smart Pre-fill Debounced No KK state
  const [familyMembers, setFamilyMembers] = useState<AnggotaKeluargaLookup[]>([]);
  const kkTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastFetchedKkRef = useRef<string>("");
  const prevStatusKeluargaRef = useRef<string>(statusKeluargaValue);
  const prevJenisKelaminRef = useRef<string>(jenisKelaminValue);

  // Evaluasi kelayakan status medis mengikuti aturan Status Usia aktif (§8.6 & _Global/02.md §1.17)
  const ambang = getAmbangUsia(aturanStatusUsia);
  const estimatedAge = useMemo(
    () => calculateAgeYears(tanggalLahirValue),
    [tanggalLahirValue],
  );
  const isStatusMedisEligible =
    jenisKelaminValue === "Perempuan" &&
    estimatedAge !== null &&
    estimatedAge >= ambang.statusMedisMinTahun &&
    estimatedAge < ambang.lansiaMinTahun;

  // Register custom date fields for react-hook-form validation
  useEffect(() => {
    register("tanggal_lahir", { required: "Tanggal lahir wajib diisi." });
    register("tanggal_meninggal");
  }, [register]);

  // Reset status_medis jika tidak lagi memenuhi eligibility
  useEffect(() => {
    if (!isStatusMedisEligible) {
      setValue("status_medis", null);
    }
  }, [isStatusMedisEligible, setValue]);

  // Reset form saat modal dibuka/tutup
  useEffect(() => {
    if (isOpen) {
      reset();
      setServerError(null);
      setNikError(null);
      setNikValid(false);
      setFamilyMembers([]);
      lastFetchedKkRef.current = "";
      prevStatusKeluargaRef.current = "Kepala Keluarga";
      prevJenisKelaminRef.current = "Laki-laki";
    }
  }, [isOpen, reset]);

  // Real-time debounced NIK uniqueness check (§4.5, _Global/02.md §1.2, §16.6)
  useEffect(() => {
    if (isBayiTanpaNik) {
      setNikError(null);
      setNikValid(false);
      setNikChecking(false);
      return;
    }

    const trimmed = nikValue?.trim() || "";
    if (trimmed.length !== 16) {
      setNikValid(false);
      if (trimmed.length > 0 && !/^\d+$/.test(trimmed)) {
        setNikError("NIK hanya boleh berisi angka.");
      } else {
        setNikError(null);
      }
      setNikChecking(false);
      return;
    }

    if (!/^\d{16}$/.test(trimmed)) {
      setNikError("NIK hanya boleh berisi angka.");
      setNikValid(false);
      setNikChecking(false);
      return;
    }

    // Debounce check 350ms
    setNikChecking(true);
    setNikError(null);
    setNikValid(false);

    const controller = new AbortController();
    if (nikTimeoutRef.current) clearTimeout(nikTimeoutRef.current);
    nikTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await fetchClient(
          `/api/warga/check-nik?nik=${encodeURIComponent(trimmed)}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 10_000,
            signal: controller.signal,
            errorContext: "pendaftaran/tambah-warga-check-nik",
          },
        );
        const data = await readJsonSafely<{ isUnique?: boolean }>(res);
        if (!res.ok || !data || typeof data.isUnique !== "boolean") {
          setNikValid(false);
          return;
        }
        if (data.isUnique) {
          setNikValid(true);
          setNikError(null);
        } else {
          setNikValid(false);
          // §4.5: Pesan error baku jika NIK telah terdaftar
          setNikError(PESAN_NIK_SUDAH_TERDAFTAR);
        }
      } catch (err) {
        if (isAbortError(err)) return;
        setNikValid(false);
      } finally {
        if (!controller.signal.aborted) {
          setNikChecking(false);
        }
      }
    }, 350);

    return () => {
      controller.abort();
      if (nikTimeoutRef.current) clearTimeout(nikTimeoutRef.current);
    };
  }, [nikValue, isBayiTanpaNik]);

  // Real-time debounced No KK lookup & Smart Pre-fill (§1.1, §1.2)
  useEffect(() => {
    const trimmed = noKkValue?.trim() || "";
    if (trimmed.length !== 16 || !/^\d{16}$/.test(trimmed)) {
      if (lastFetchedKkRef.current !== "") {
        lastFetchedKkRef.current = "";
        setFamilyMembers([]);
      }
      return;
    }

    if (trimmed === lastFetchedKkRef.current) {
      return;
    }

    const controller = new AbortController();
    if (kkTimeoutRef.current) clearTimeout(kkTimeoutRef.current);
    kkTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await fetchClient(
          `/api/warga/by-kk?no_kk=${encodeURIComponent(trimmed)}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 10_000,
            signal: controller.signal,
            errorContext: "pendaftaran/tambah-warga-by-kk",
          },
        );
        if (res.ok) {
          const json = await readJsonSafely<{ data?: AnggotaKeluargaLookup[] }>(res);
          const members: AnggotaKeluargaLookup[] = Array.isArray(json?.data) ? json.data : [];
          lastFetchedKkRef.current = trimmed;
          setFamilyMembers(members);

          // Terapkan auto-fill saat 16 digit no_kk selesai diisi
          const prefill = hitungAutoFillRelasi(members, statusKeluargaValue, jenisKelaminValue);
          setValue("nama_ayah", prefill.nama_ayah);
          setValue("nama_ibu", prefill.nama_ibu);
          setValue("nama_pasangan", prefill.nama_pasangan);
        }
      } catch (err) {
        if (isAbortError(err)) return;
        console.error("Error looking up family members by no_kk:", err);
      }
    }, 350);

    return () => {
      controller.abort();
      if (kkTimeoutRef.current) clearTimeout(kkTimeoutRef.current);
    };
  }, [noKkValue, statusKeluargaValue, jenisKelaminValue, setValue]);

  // Reaktif terhadap perubahan status_keluarga atau jenis_kelamin
  useEffect(() => {
    const statusChanged = prevStatusKeluargaRef.current !== statusKeluargaValue;
    const jkChanged = prevJenisKelaminRef.current !== jenisKelaminValue;
    prevStatusKeluargaRef.current = statusKeluargaValue;
    prevJenisKelaminRef.current = jenisKelaminValue;

    if ((statusChanged || jkChanged) && familyMembers.length > 0) {
      const prefill = hitungAutoFillRelasi(familyMembers, statusKeluargaValue, jenisKelaminValue);
      setValue("nama_ayah", prefill.nama_ayah);
      setValue("nama_ibu", prefill.nama_ibu);
      setValue("nama_pasangan", prefill.nama_pasangan);
    }
  }, [statusKeluargaValue, jenisKelaminValue, familyMembers, setValue]);

  const onSubmit = async (data: FormData) => {
    // Validasi pencegahan NIK terdaftar (§4.5)
    if (!data.is_bayi_tanpa_nik && nikError) {
      return;
    }

    setIsSubmitting(true);
    setServerError(null);

    try {
      const payload: Record<string, unknown> = {
        nama: data.nama.trim(),
        jenis_kelamin: data.jenis_kelamin,
        tanggal_lahir: data.tanggal_lahir,
        no_kk: data.no_kk.trim(),
        status_keluarga: data.status_keluarga,
        status_pernikahan: data.status_pernikahan,
        nama_pasangan: data.nama_pasangan?.trim() || null,
        nama_ayah: data.nama_ayah?.trim() || null,
        nama_ibu: data.nama_ibu?.trim() || null,
        rt_rw: data.rt_rw.trim(),
        domisili: data.domisili,
        alamat: data.alamat?.trim() || null,
        no_hp: data.no_hp?.trim() || null,
        status_medis: isStatusMedisEligible ? (data.status_medis || null) : null,
        status_keaktifan_warga: data.status_keaktifan_warga || "Aktif",
        tanggal_meninggal:
          data.status_keaktifan_warga === "Meninggal" && data.tanggal_meninggal
            ? data.tanggal_meninggal
            : null,
        is_bayi_tanpa_nik: Boolean(data.is_bayi_tanpa_nik),
      };

      if (!data.is_bayi_tanpa_nik && data.nik) {
        payload.nik = data.nik.trim();
      }

      // 1. Validasi frontend Zod sebelum request (§4.5, §16.6)
      const validated = createWargaMejaPendaftaranSchema.parse(payload);

      // 2. Kirim ke endpoint backend Meja Pendaftaran
      const res = await fetchClient("/api/meja-pendaftaran/warga", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validated),
        retries: 0,
        timeoutMs: 20_000,
        errorContext: "pendaftaran/tambah-warga-submit",
      });

      const json = await readJsonSafely<{ success?: boolean; data?: WargaWithDerived; error?: string; message?: string }>(res);
      if (!res.ok || !json?.success || !json.data) {
        throw new Error(
          extractResponseErrorMessage(json, "Gagal menambahkan data warga."),
        );
      }

      const created: WargaWithDerived = json.data;

      // Post-Processing: Warga langsung dapat dipilih untuk pendaftaran (§5.2)
      onWargaCreated(created);
      onClose();
    } catch (err: unknown) {
      setServerError(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat menambahkan data warga.",
          "pendaftaran/tambah-warga-submit",
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const todayStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const isSaveDisabled =
    isSubmitting ||
    nikChecking ||
    (!isBayiTanpaNik && (Boolean(nikError) || !nikValid));

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      size="xl"
      hideCloseButton={true}
      closeOnBackdropClick={false}
      closeOnEsc={false}
      title={
        <div className="flex items-center gap-2.5 text-gray-900 font-bold text-lg">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-green-50 text-green-600 border border-green-200">
            <UserPlus className="h-5 w-5 stroke-[2]" />
          </div>
          <span>Tambah Warga</span>
        </div>
      }
      description={
        <span>
          Lengkapi data warga baru untuk disimpan ke master warga. Seluruh field otomatis
          (ID, usia, usia bulan, sasaran individu) akan dihitung secara sistematis.
        </span>
      }
      className="max-w-2xl"
      footer={
        <div className="flex justify-end space-x-3">
          <Button
            type="button"
            id="tambah-warga-kembali-btn"
            variant="outline"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Kembali
          </Button>

          <Button
            type="submit"
            form="form-tambah-warga-pendaftaran"
            id="tambah-warga-simpan-btn"
            variant="default"
            disabled={isSaveDisabled}
            isLoading={isSubmitting}
            loadingLabel="Menyimpan..."
          >
            Simpan
          </Button>
        </div>
      }
    >
      <form id="form-tambah-warga-pendaftaran" onSubmit={handleSubmit(onSubmit)} className="flex flex-col space-y-4">
        <div className="flex flex-col space-y-3.5 py-1">
          {/* Server Error Notice */}
          {serverError && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{serverError}</span>
            </div>
          )}

          {/* §4.3 Opsi “Bayi Belum Punya NIK” */}
          <div className="flex items-start gap-3 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
            <input
              type="checkbox"
              id="is_bayi_tanpa_nik"
              {...register("is_bayi_tanpa_nik")}
              onChange={(e) => {
                setValue("is_bayi_tanpa_nik", e.target.checked);
                if (e.target.checked) {
                  setValue("nik", "");
                }
              }}
              className="mt-0.5 h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
            />
            <label htmlFor="is_bayi_tanpa_nik" className="text-xs text-emerald-950 cursor-pointer">
              <span className="font-semibold flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                Bayi Belum Punya NIK
              </span>
              <p className="mt-0.5 text-emerald-800 text-[11px] leading-relaxed">
                Opsi untuk bayi baru lahir yang belum terdaftar di KK. Sistem akan otomatis membuat{" "}
                <strong className="font-semibold">NIK Sementara</strong> 16 digit berawalan{" "}
                <strong className="font-semibold">99</strong> sesuai tanggal lahir dan nomor urut sistem.
              </p>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* 1. NIK */}
            <div className="flex flex-col space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-gray-700">
                  NIK {!isBayiTanpaNik && <span className="text-red-500">*</span>}
                </label>
                {nikChecking && (
                  <span className="flex items-center gap-1 text-[11px] text-gray-500">
                    <Loader2 className="h-3 w-3 animate-spin text-green-600" />
                    Memeriksa NIK…
                  </span>
                )}
                {nikValid && !isBayiTanpaNik && (
                  <span className="flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    NIK Tersedia
                  </span>
                )}
              </div>
              <input
                type="text"
                id="tambah-warga-nik"
                maxLength={16}
                disabled={isBayiTanpaNik}
                placeholder={
                  isBayiTanpaNik
                    ? "(Otomatis dibuat sistem: 99+DDMMYY+Urut)"
                    : "16 digit angka KTP"
                }
                {...register("nik")}
                className={cn(
                  "h-9 w-full rounded-lg border px-3 py-1.5 text-xs text-gray-800",
                  "focus:outline-none transition-colors",
                  isBayiTanpaNik
                    ? "bg-gray-100 text-gray-500 cursor-not-allowed border-gray-200"
                    : nikError
                    ? "border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-1 focus:ring-red-500"
                    : nikValid
                    ? "border-emerald-400 bg-emerald-50/20 focus:border-emerald-500"
                    : "border-gray-200 focus:border-green-500 focus:ring-1 focus:ring-green-500",
                )}
              />
              {nikError && (
                <span className="text-[11px] font-medium text-red-600 flex items-center gap-1 mt-0.5">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  {nikError}
                </span>
              )}
            </div>

            {/* 2. Nama Lengkap */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Nama Lengkap <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                id="tambah-warga-nama"
                maxLength={100}
                placeholder="Contoh: Siti Aminah"
                {...register("nama", { required: "Nama tidak boleh kosong." })}
                className={cn(
                  "h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800",
                  "focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500",
                  errors.nama && "border-red-400 bg-red-50/30",
                )}
              />
              {errors.nama && (
                <span className="text-[11px] text-red-600">{errors.nama.message}</span>
              )}
            </div>

            {/* 3. Jenis Kelamin */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Jenis Kelamin <span className="text-red-500">*</span>
              </label>
              <select
                id="tambah-warga-jenis-kelamin"
                {...register("jenis_kelamin")}
                className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-green-500 focus:outline-none"
              >
                {JENIS_KELAMIN_VALUES.map((jk) => (
                  <option key={jk} value={jk}>
                    {jk === "Laki-laki" ? "Laki-Laki" : jk}
                  </option>
                ))}
              </select>
            </div>

            {/* 4. Tanggal Lahir */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Tanggal Lahir <span className="text-red-500">*</span>
              </label>
              <DatepickerDMY
                id="tambah-warga-tanggal-lahir"
                max={todayStr}
                value={tanggalLahirValue || ""}
                onChange={(newVal) => {
                  setValue("tanggal_lahir", newVal, { shouldValidate: true });
                }}
                hasError={Boolean(errors.tanggal_lahir)}
                placeholder="Pilih tanggal lahir"
              />
              {errors.tanggal_lahir && (
                <span className="text-[11px] text-red-600">
                  {errors.tanggal_lahir.message}
                </span>
              )}
            </div>

            {/* 5. Nomor KK */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Nomor KK (16 digit) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                id="tambah-warga-no-kk"
                maxLength={16}
                placeholder="16 digit nomor KK"
                {...register("no_kk", { required: "Nomor KK wajib diisi." })}
                className={cn(
                  "h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800",
                  "focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500",
                  errors.no_kk && "border-red-400 bg-red-50/30",
                )}
              />
              {errors.no_kk && (
                <span className="text-[11px] text-red-600">{errors.no_kk.message}</span>
              )}
            </div>

            {/* 6. RT/RW */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                RT/RW (Format DD/RW, contoh: 01/05) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                id="tambah-warga-rt-rw"
                maxLength={5}
                placeholder="Contoh: 01/05"
                {...register("rt_rw", { required: "RT/RW wajib diisi." })}
                className={cn(
                  "h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800",
                  "focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500",
                  errors.rt_rw && "border-red-400 bg-red-50/30",
                )}
              />
              {errors.rt_rw && (
                <span className="text-[11px] text-red-600">{errors.rt_rw.message}</span>
              )}
            </div>

            {/* Domisili */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Domisili <span className="text-red-500">*</span>
              </label>
              <select
                id="tambah-warga-domisili"
                {...register("domisili", { required: "Domisili wajib dipilih." })}
                className={cn(
                  "h-9 w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800",
                  "focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500",
                  errors.domisili && "border-red-400 bg-red-50/30",
                )}
              >
                {DOMISILI_VALUES.map((dom) => (
                  <option key={dom} value={dom}>
                    {dom}
                  </option>
                ))}
              </select>
              {errors.domisili && (
                <span className="text-[11px] text-red-600">{errors.domisili.message}</span>
              )}
            </div>

            {/* 7. Status Hubungan Keluarga */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Status Hubungan Keluarga <span className="text-red-500">*</span>
              </label>
              <select
                id="tambah-warga-status-keluarga"
                {...register("status_keluarga")}
                className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-green-500 focus:outline-none"
              >
                {STATUS_KELUARGA_VALUES.map((sk) => (
                  <option key={sk} value={sk}>
                    {sk}
                  </option>
                ))}
              </select>
            </div>

            {/* 8. Status Pernikahan */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Status Pernikahan <span className="text-red-500">*</span>
              </label>
              <select
                id="tambah-warga-status-pernikahan"
                {...register("status_pernikahan")}
                className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-green-500 focus:outline-none"
              >
                {STATUS_PERNIKAHAN_VALUES.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
            </div>

            {/* 9. Nama Pasangan */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Nama Pasangan (opsional)
              </label>
              <input
                type="text"
                id="tambah-warga-nama-pasangan"
                maxLength={100}
                placeholder="Nama suami atau istri"
                {...register("nama_pasangan")}
                className="h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800 focus:border-green-500 focus:outline-none"
              />
            </div>

            {/* 10. Nomor HP */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Nomor HP (opsional)
              </label>
              <input
                type="text"
                id="tambah-warga-no-hp"
                maxLength={15}
                placeholder="Contoh: 081234567890"
                {...register("no_hp")}
                className="h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800 focus:border-green-500 focus:outline-none"
              />
            </div>

            {/* 11. Nama Ayah */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Nama Ayah (opsional)
              </label>
              <input
                type="text"
                id="tambah-warga-nama-ayah"
                maxLength={100}
                placeholder="Nama ayah kandung"
                {...register("nama_ayah")}
                className="h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800 focus:border-green-500 focus:outline-none"
              />
            </div>

            {/* 12. Nama Ibu */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Nama Ibu (opsional)
              </label>
              <input
                type="text"
                id="tambah-warga-nama-ibu"
                maxLength={100}
                placeholder="Nama ibu kandung"
                {...register("nama_ibu")}
                className="h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800 focus:border-green-500 focus:outline-none"
              />
            </div>

            {/* 13. Alamat */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Alamat (opsional)
              </label>
              <input
                type="text"
                id="tambah-warga-alamat"
                maxLength={255}
                placeholder="Contoh: Jl. Kenanga No. 5"
                {...register("alamat")}
                className="h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800 focus:border-green-500 focus:outline-none"
              />
            </div>

            {/* 14. Status Medis (§8 & _Global/02.md §1.17) */}
            <div className="flex flex-col space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-gray-700">
                  Status Medis
                </label>
                {!isStatusMedisEligible && (
                  <span className="text-[10px] text-gray-400">
                    {jenisKelaminValue === "Perempuan" &&
                    estimatedAge !== null &&
                    estimatedAge < ambang.statusMedisMinTahun
                      ? `(Terkunci untuk anak < ${ambang.statusMedisMinTahun} th)`
                      : `(Khusus perempuan usia ${ambang.statusMedisMinTahun}–${ambang.statusMedisMaxTahun} th)`}
                  </span>
                )}
              </div>
              <select
                id="tambah-warga-status-medis"
                disabled={!isStatusMedisEligible}
                {...register("status_medis")}
                className={cn(
                  "h-9 w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-green-500 focus:outline-none",
                  !isStatusMedisEligible && "bg-gray-100 text-gray-400 cursor-not-allowed",
                )}
              >
                <option value="">Tidak ada</option>
                {STATUS_MEDIS_VALUES.map((sm) => (
                  <option key={sm} value={sm}>
                    {sm}
                  </option>
                ))}
              </select>
            </div>

            {/* 15. Status Keaktifan Warga (_Global/02.md §1.18) */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Status Keaktifan
              </label>
              <select
                id="tambah-warga-status-keaktifan"
                {...register("status_keaktifan_warga")}
                className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-green-500 focus:outline-none"
              >
                {STATUS_KEAKTIFAN_VALUES.map((sk) => (
                  <option key={sk} value={sk}>
                    {sk}
                  </option>
                ))}
              </select>
            </div>

            {/* 16. Tanggal Meninggal (hanya jika Meninggal) */}
            {statusKeaktifanValue === "Meninggal" && (
              <div className="flex flex-col space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-red-700">
                  Tanggal Meninggal <span className="text-red-500">*</span>
                </label>
                <DatepickerDMY
                  id="tambah-warga-tanggal-meninggal"
                  max={todayStr}
                  value={watch("tanggal_meninggal") || ""}
                  onChange={(newVal) => {
                    setValue("tanggal_meninggal", newVal, { shouldValidate: true });
                  }}
                  hasError={Boolean(errors.tanggal_meninggal)}
                  placeholder="Pilih tanggal meninggal"
                />
              </div>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
