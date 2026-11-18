"use client";

import React, { useState, useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { AlertCircle, CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import {
  createWargaSchema,
  JENIS_KELAMIN_VALUES,
  STATUS_KELUARGA_VALUES,
  STATUS_PERNIKAHAN_VALUES,
  DOMISILI_VALUES,
  PESAN_NIK_SUDAH_TERDAFTAR,
  type CreateWargaInput,
} from "@/lib/validations/schema";
import type { WargaWithDerived } from "@/server/data";

interface TambahWargaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onWargaCreated: (newWarga: WargaWithDerived) => void;
}

interface FormData extends Omit<CreateWargaInput, "nik"> {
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

export function TambahWargaModal({
  isOpen,
  onClose,
  onWargaCreated,
}: TambahWargaModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  // Real-time debounced NIK uniqueness state (§14.3, §14.4)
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
    },
  });

  const isBayiTanpaNik = watch("is_bayi_tanpa_nik");
  const nikValue = watch("nik");
  const noKkValue = watch("no_kk");
  const statusKeluargaValue = watch("status_keluarga");
  const jenisKelaminValue = watch("jenis_kelamin");

  // Smart Pre-fill Debounced No KK state
  const [familyMembers, setFamilyMembers] = useState<AnggotaKeluargaLookup[]>([]);
  const kkTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastFetchedKkRef = useRef<string>("");
  const prevStatusKeluargaRef = useRef<string>(statusKeluargaValue);
  const prevJenisKelaminRef = useRef<string>(jenisKelaminValue);

  // Reset form when modal opens/closes
  useEffect(() => {
    if (isOpen) {
      reset();
      setServerError(null);
      setNikError(null);
      setNikValid(false);
      setShowSuccessModal(false);
      setFamilyMembers([]);
      lastFetchedKkRef.current = "";
      prevStatusKeluargaRef.current = "Kepala Keluarga";
      prevJenisKelaminRef.current = "Laki-laki";
    }
  }, [isOpen, reset]);

  useEffect(() => {
    register("tanggal_lahir", { required: "Tanggal lahir wajib diisi." });
  }, [register]);

  const handleCloseSuccessModal = () => {
    setShowSuccessModal(false);
    setFamilyMembers([]);
    lastFetchedKkRef.current = "";
    reset();
    onClose();
  };

  // Real-time debounced NIK uniqueness check (§14.3, §14.4)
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

    if (nikTimeoutRef.current) clearTimeout(nikTimeoutRef.current);
    nikTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/warga/check-nik?nik=${encodeURIComponent(trimmed)}`,
          { cache: "no-store" },
        );
        const data = await res.json();
        if (data.isUnique) {
          setNikValid(true);
          setNikError(null);
        } else {
          setNikValid(false);
          // §14.4: Teks "NIK sudah terdaftar." ditampilkan secara otomatis
          setNikError(PESAN_NIK_SUDAH_TERDAFTAR);
        }
      } catch {
        // Fallback if check fails
        setNikValid(false);
      } finally {
        setNikChecking(false);
      }
    }, 350);

    return () => {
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

    if (kkTimeoutRef.current) clearTimeout(kkTimeoutRef.current);
    kkTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/warga/by-kk?no_kk=${encodeURIComponent(trimmed)}`,
          { cache: "no-store" },
        );
        if (res.ok) {
          const json = await res.json();
          const members: AnggotaKeluargaLookup[] = Array.isArray(json.data) ? json.data : [];
          lastFetchedKkRef.current = trimmed;
          setFamilyMembers(members);

          // Terapkan auto-fill saat 16 digit no_kk selesai diisi
          const prefill = hitungAutoFillRelasi(members, statusKeluargaValue, jenisKelaminValue);
          setValue("nama_ayah", prefill.nama_ayah);
          setValue("nama_ibu", prefill.nama_ibu);
          setValue("nama_pasangan", prefill.nama_pasangan);
        }
      } catch (err) {
        console.error("Error looking up family members by no_kk:", err);
      }
    }, 350);

    return () => {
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
      };

      if (!data.is_bayi_tanpa_nik) {
        payload.nik = data.nik?.trim();
      }

      // Validasi frontend Zod sebelum request (§16.6)
      const validated = createWargaSchema.parse(payload);

      const res = await fetch("/api/bidan/master-warga/warga", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validated),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal menambahkan data warga.");
      }

      const created: WargaWithDerived = json.data;
      onWargaCreated(created);
      setShowSuccessModal(true);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setServerError(err.message);
      } else {
        setServerError("Terjadi kesalahan saat menambahkan data warga.");
      }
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
      onClose={showSuccessModal ? handleCloseSuccessModal : () => {
        if (!isSubmitting) onClose();
      }}
      title={showSuccessModal ? undefined : "Tambah Warga"}
      hideCloseButton={true}
      closeOnBackdropClick={false}
      closeOnEsc={false}
      size={showSuccessModal ? "sm" : "max-w-2xl"}
      className={cn(
        "transition-all duration-300 ease-in-out",
        showSuccessModal && "text-center"
      )}
    >
      {showSuccessModal ? (
        <div className="flex flex-col items-center justify-center p-4 space-y-4 animate-in fade-in zoom-in-95 duration-200">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm animate-in zoom-in-90 duration-200">
            <CheckCircle2 className="h-8 w-8 stroke-[2]" />
          </div>

          <div className="space-y-1">
            <h4
              id="tambah-warga-success-title"
              className="text-base font-bold text-gray-900"
            >
              Warga telah ditambahkan
            </h4>
            <p className="text-xs text-gray-500 leading-relaxed max-w-xs">
              Data warga baru berhasil disimpan ke dalam sistem.
            </p>
          </div>

          <div className="pt-2 w-full">
            <Button
              id="tambah-warga-success-btn"
              type="button"
              variant="default"
              onClick={handleCloseSuccessModal}
              className="w-full text-xs h-10 rounded-xl font-semibold shadow-sm"
            >
              Selesai
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col space-y-4">
          <div className="flex flex-col space-y-3.5">
            {/* Server Error Notice */}
            {serverError && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{serverError}</span>
              </div>
            )}

            {/* Opsi Bayi Baru Lahir (NIK Sementara) (§1.2) */}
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
                  Bayi Baru Lahir (Belum ada NIK KTP / Terbitkan NIK Sementara)
                </span>
                <p className="mt-0.5 text-emerald-800 text-[11px] leading-relaxed">
                  Sistem akan secara otomatis membuat NIK Sementara 16-digit berawalan{" "}
                  <strong className="font-semibold">99</strong> sesuai tanggal lahir dan nomor urut sistem.
                </p>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* NIK */}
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
                {/* Pesan NIK Terdaftar otomatis (§14.4) */}
                {nikError && (
                  <span className="text-[11px] font-medium text-red-600 flex items-center gap-1 mt-0.5">
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    {nikError}
                  </span>
                )}
              </div>

              {/* Nama Lengkap */}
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

              {/* Jenis Kelamin */}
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

              {/* Tanggal Lahir */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  Tanggal Lahir <span className="text-red-500">*</span>
                </label>
                <DatepickerDMY
                  id="tambah-warga-tanggal-lahir"
                  max={todayStr}
                  value={watch("tanggal_lahir") || ""}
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

              {/* Nomor KK */}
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

              {/* RT/RW */}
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

              {/* Status Keluarga */}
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

              {/* Status Pernikahan */}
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

              {/* Nama Pasangan */}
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

              {/* Nomor HP */}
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

              {/* Nama Ayah */}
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

              {/* Nama Ibu */}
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

              {/* Alamat */}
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
            </div>

            {/* Status Keaktifan Warga (Default: Aktif) */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-600">
              <div>
                <span className="font-semibold text-gray-800">Status Keaktifan Awal:</span>{" "}
                <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200">
                  Aktif
                </span>
              </div>
              <span className="text-[11px] text-gray-400">Default warga terdaftar baru</span>
            </div>

            {/* Batas Kewenangan Status Medis */}
            <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/70 text-xs text-amber-900">
              <span className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                Kewenangan Status Medis
              </span>
              <p className="mt-0.5 text-amber-800 text-[11px] leading-relaxed">
                Field Status Medis (Ibu Hamil, Ibu Nifas, Ibu Menyusui) tidak diinput saat pendaftaran warga baru oleh Bidan.
                Status medis dikelola secara eksklusif oleh <strong className="font-semibold">Kader di Meja Pendaftaran</strong>.
              </p>
            </div>
          </div>

          {/* §10.2 Tombol Form: Simpan dan Kembali di pojok kanan bawah */}
          <div className="sticky bottom-0 bg-white/95 backdrop-blur-sm pt-4 pb-1 border-t border-gray-100 flex justify-end space-x-3 mt-4 z-10">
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
              id="tambah-warga-simpan-btn"
              variant="default"
              disabled={isSaveDisabled}
              isLoading={isSubmitting}
              loadingLabel="Menyimpan..."
            >
              Simpan
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
