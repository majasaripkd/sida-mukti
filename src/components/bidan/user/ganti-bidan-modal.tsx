"use client";

import React, { useState, useEffect } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BellOff,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldAlert,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatepickerDMY, formatToDMY } from "@/components/ui/datepicker-dmy";
import { gantiBidanAction } from "@/server/actions";
import {
  getTodayJakartaDateString,
  validateFotoBidanFile,
} from "@/lib/validations/bidan";
import { evaluatePasswordComplexity } from "@/lib/validations/account";
import type { BidanWithDerived } from "@/server/bidan-profile";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";

interface GantiBidanModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentProfile: BidanWithDerived | null;
  latestTanggalSelesai?: string | null;
  onSuccess: (updatedProfile: BidanWithDerived) => void;
}

type ModalStep = "form" | "confirm";

function isSafePreviewSrc(src: string | null | undefined): src is string {
  if (!src) return false;
  const trimmed = src.trim();
  return (
    trimmed.startsWith("blob:") ||
    (trimmed.startsWith("/") && !trimmed.startsWith("//")) ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  );
}

/**
 * Modal Pop-up Pergantian Bidan / Serah Terima Jabatan dengan Pengarsipan Otomatis.
 *
 * Konfirmasi berlapis:
 *   1. Form data bidan baru + tanggal serah terima (WIB) + alasan (opsional)
 *      + opsi ganti kata sandi akun baru + opsi cabut notifikasi push perangkat lama (default aktif).
 *   2. Ringkasan dampak (termasuk peringatan perubahan email login) & verifikasi kata sandi akun saat ini.
 *   3. Pop-up sukses setelah transaksi atomik selesai.
 *
 * Catatan perlindungan foto:
 *   - Foto profil bidan baru selalu dimulai kosong (tidak pernah mewarisi foto bidan lama).
 *   - Foto profil bidan lama tetap utuh di arsip riwayat_bidan.
 */
export function GantiBidanModal({
  isOpen,
  onClose,
  currentProfile,
  latestTanggalSelesai = null,
  onSuccess,
}: GantiBidanModalProps) {
  const [todayWib, setTodayWib] = useState<string>(() =>
    getTodayJakartaDateString(),
  );

  const [step, setStep] = useState<ModalStep>("form");
  const [formData, setFormData] = useState({
    nik: "",
    nama_bidan: "",
    tanggal_lahir: "",
    alamat: "",
    rt_rw: "",
    no_hp: "",
    email: "",
    tanggal_selesai: todayWib,
    alasan_pergantian: "",
  });

  // Foto profil baru selalu mulai kosong (dilarang mewarisi foto bidan lama)
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Opsi keamanan akun
  const [gantiPasswordBaru, setGantiPasswordBaru] = useState(false);
  const [passwordBaru, setPasswordBaru] = useState("");
  const [konfirmasiPasswordBaru, setKonfirmasiPasswordBaru] = useState("");
  const [showPasswordBaru, setShowPasswordBaru] = useState(false);
  const [showKonfirmasiPasswordBaru, setShowKonfirmasiPasswordBaru] =
    useState(false);
  const [cabutPushLama, setCabutPushLama] = useState(true);

  // Otorisasi langkah konfirmasi
  const [passwordKonfirmasi, setPasswordKonfirmasi] = useState("");
  const [showPasswordKonfirmasi, setShowPasswordKonfirmasi] = useState(false);

  // State request & umpan balik
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [savedProfile, setSavedProfile] = useState<BidanWithDerived | null>(
    null,
  );

  // Reset form setiap kali modal dibuka
  useEffect(() => {
    if (isOpen && !showSuccessModal) {
      const freshTodayWib = getTodayJakartaDateString();
      setTodayWib(freshTodayWib);
      setStep("form");
      setFormData({
        nik: "",
        nama_bidan: "",
        tanggal_lahir: "",
        alamat: "",
        rt_rw: "",
        no_hp: "",
        email: "",
        tanggal_selesai: freshTodayWib,
        alasan_pergantian: "",
      });
      setSelectedFile(null);
      setPreviewUrl(null);
      setGantiPasswordBaru(false);
      setPasswordBaru("");
      setKonfirmasiPasswordBaru("");
      setShowPasswordBaru(false);
      setShowKonfirmasiPasswordBaru(false);
      setCabutPushLama(true);
      setPasswordKonfirmasi("");
      setShowPasswordKonfirmasi(false);
      setIsSaving(false);
      setErrorMessage(null);
    }
  }, [isOpen, showSuccessModal]);

  useEffect(() => {
    if (!isOpen) {
      setShowSuccessModal(false);
      setSavedProfile(null);
    }
  }, [isOpen]);

  // Cleanup object URL agar tidak terjadi memory leak
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const complexity = evaluatePasswordComplexity(passwordBaru);
  const isPasswordBaruValid = passwordBaru.length > 0 && complexity.isValid;
  const isKonfirmasiBaruValid =
    konfirmasiPasswordBaru.length > 0 &&
    konfirmasiPasswordBaru === passwordBaru;
  const isKonfirmasiBaruMismatch =
    konfirmasiPasswordBaru.length > 0 &&
    konfirmasiPasswordBaru !== passwordBaru;

  const hitungUsiaPreview = (tglLahir: string): string => {
    if (!tglLahir) return "-";
    const birth = new Date(`${tglLahir}T00:00:00`);
    if (Number.isNaN(birth.getTime())) return "-";
    const [ty, tm, td] = todayWib.split("-").map(Number);
    const [by, bm, bd] = tglLahir.split("-").map(Number);
    if (!ty || !tm || !td || !by || !bm || !bd) return "-";
    let age = ty - by;
    if (tm < bm || (tm === bm && td < bd)) {
      age--;
    }
    return age >= 0 ? `${age} Tahun` : "-";
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    if (name === "nik") {
      const numericValue = value.replace(/\D/g, "").slice(0, 16);
      setFormData((prev) => ({ ...prev, nik: numericValue }));
      setErrorMessage(null);
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
    setErrorMessage(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const check = validateFotoBidanFile(file);
    if (!check.valid) {
      setErrorMessage(check.error || "Berkas foto profil tidak valid.");
      e.target.value = "";
      return;
    }

    setErrorMessage(null);
    setSelectedFile(file);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
  };

  const handleRemovePhoto = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
  };

  const validateStepOne = (): string | null => {
    if (!currentProfile) return "Data bidan aktif saat ini tidak ditemukan.";

    const trimmedNik = formData.nik.trim();
    if (!/^\d{16}$/.test(trimmedNik)) {
      return "NIK bidan baru harus berjumlah tepat 16 digit angka.";
    }

    const trimmedNama = formData.nama_bidan.trim();
    if (!trimmedNama) return "Nama lengkap bidan baru wajib diisi.";
    if (trimmedNama.length > 100)
      return "Nama bidan baru maksimal 100 karakter.";

    if (
      trimmedNik === currentProfile.nik &&
      trimmedNama.toLowerCase() ===
        currentProfile.nama_bidan.trim().toLowerCase()
    ) {
      return "Data NIK dan nama bidan baru sama dengan bidan aktif saat ini. Gunakan tombol Edit Profil untuk memperbarui data bidan aktif.";
    }

    if (!formData.tanggal_lahir) return "Tanggal lahir bidan baru wajib diisi.";
    if (formData.tanggal_lahir > todayWib) {
      return "Tanggal lahir tidak boleh berada setelah hari ini (WIB).";
    }

    if (!formData.no_hp.trim()) return "Nomor HP bidan baru wajib diisi.";
    if (formData.no_hp.trim().length > 15) {
      return "Nomor HP maksimal 15 karakter.";
    }

    const trimmedEmail = formData.email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return "Format email bidan baru tidak valid.";
    }

    if (!formData.alamat.trim()) return "Alamat domisili baru wajib diisi.";
    if (!/^(0[1-9]|[1-9]\d)\/(0[1-9]|[1-9]\d)$/.test(formData.rt_rw.trim())) {
      return "Format RT/RW tidak valid. Gunakan format DD/RW (contoh: 01/05).";
    }

    if (!formData.tanggal_selesai) {
      return "Tanggal serah terima jabatan wajib diisi.";
    }
    if (formData.tanggal_selesai > todayWib) {
      return "Tanggal serah terima tidak boleh berada setelah tanggal hari ini (WIB).";
    }
    if (latestTanggalSelesai && formData.tanggal_selesai < latestTanggalSelesai) {
      return `Tanggal serah terima (${formatToDMY(formData.tanggal_selesai)}) tidak boleh lebih awal dari tanggal mulai tugas bidan aktif (${formatToDMY(latestTanggalSelesai)}).`;
    }

    if (formData.alasan_pergantian.trim().length > 255) {
      return "Alasan atau catatan pergantian maksimal 255 karakter.";
    }

    if (gantiPasswordBaru) {
      if (!isPasswordBaruValid) {
        return "Kata sandi baru belum memenuhi seluruh kriteria keamanan.";
      }
      if (!isKonfirmasiBaruValid) {
        return "Konfirmasi kata sandi baru harus sama persis dengan kata sandi baru.";
      }
    }

    return null;
  };

  const handleProceedToConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateStepOne();
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }
    setErrorMessage(null);
    setStep("confirm");
  };

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProfile) return;

    if (!passwordKonfirmasi) {
      setErrorMessage(
        "Kata sandi akun saat ini wajib diisi untuk otorisasi serah terima jabatan.",
      );
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    try {
      const submitData = new FormData();
      submitData.append("nik", formData.nik.trim());
      submitData.append("nama_bidan", formData.nama_bidan.trim());
      submitData.append("tanggal_lahir", formData.tanggal_lahir);
      submitData.append("alamat", formData.alamat.trim());
      submitData.append("rt_rw", formData.rt_rw.trim());
      submitData.append("no_hp", formData.no_hp.trim());
      submitData.append("email", formData.email.trim());
      submitData.append("tanggal_selesai", formData.tanggal_selesai);
      submitData.append(
        "alasan_pergantian",
        formData.alasan_pergantian.trim(),
      );
      submitData.append("password_konfirmasi", passwordKonfirmasi);
      submitData.append(
        "ganti_password_baru",
        gantiPasswordBaru ? "true" : "false",
      );
      if (gantiPasswordBaru) {
        submitData.append("password_baru", passwordBaru);
        submitData.append(
          "konfirmasi_password_baru",
          konfirmasiPasswordBaru,
        );
      }
      submitData.append("cabut_push_lama", cabutPushLama ? "true" : "false");

      if (selectedFile) {
        submitData.append("foto_file", selectedFile);
      }

      const res = await gantiBidanAction(submitData);

      if (!res.success || !res.data) {
        setErrorMessage(
          res.error || "Gagal melakukan serah terima jabatan Bidan.",
        );
        setIsSaving(false);
        return;
      }

      setSavedProfile(res.data);
      setShowSuccessModal(true);

      // Sinkronisasi data lintas tab ke Landing Page
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("sida_mukti_bidan_updated"));
        try {
          localStorage.setItem(
            "sida_mukti_bidan_sync_ts",
            Date.now().toString(),
          );
        } catch {
          // Abaikan bila localStorage tidak tersedia
        }
      }
    } catch (err) {
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat memproses pergantian Bidan.",
          "bidan/user/ganti-bidan",
        ),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCloseSuccessModal = () => {
    setShowSuccessModal(false);
    if (savedProfile) {
      onSuccess(savedProfile);
    }
    onClose();
  };

  if (!currentProfile) return null;

  const isEmailChanged =
    formData.email.trim().toLowerCase() !== currentProfile.email.toLowerCase();

  return (
    <>
      <Modal
        isOpen={isOpen && !showSuccessModal}
        onClose={onClose}
        panelKey={step}
        title={
          step === "form"
            ? "Pergantian Bidan / Serah Terima Jabatan"
            : "Konfirmasi Akhir Serah Terima Jabatan"
        }
        description={
          step === "form"
            ? "Bidan aktif saat ini akan diarsipkan otomatis (hanya baca) ke Riwayat Bidan Sebelumnya, lalu digantikan oleh bidan baru."
            : "Periksa kembali ringkasan perubahan dan masukkan kata sandi akun saat ini untuk mengotorisasi pergantian."
        }
        size="lg"
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        footer={
          step === "form" ? (
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isSaving}
                className="w-full sm:w-auto"
              >
                Kembali
              </Button>
              <Button
                id="btn-lanjut-ganti-bidan"
                type="submit"
                form="ganti-bidan-step1-form"
                variant="default"
                disabled={isSaving}
                className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white"
              >
                Lanjutkan ke Konfirmasi
              </Button>
            </div>
          ) : (
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setErrorMessage(null);
                  setStep("form");
                }}
                disabled={isSaving}
                className="w-full sm:w-auto"
              >
                Ubah Data
              </Button>
              <Button
                id="btn-konfirmasi-ganti-bidan"
                type="submit"
                form="ganti-bidan-step2-form"
                variant="default"
                disabled={isSaving || !passwordKonfirmasi}
                isLoading={isSaving}
                loadingLabel="Mengarsipkan & Mengganti..."
                className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white"
              >
                Konfirmasi &amp; Ganti Bidan
              </Button>
            </div>
          )
        }
      >
        {step === "form" ? (
          <form
            id="ganti-bidan-step1-form"
            onSubmit={handleProceedToConfirm}
            className="space-y-4"
          >
            {/* Indikator Tahapan */}
            <div className="flex items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-1">
                1. Data Bidan Baru
              </span>
              <span className="h-px flex-1 bg-gray-200" />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 text-gray-500 px-2.5 py-1">
                2. Ringkasan &amp; Otorisasi
              </span>
            </div>

            {/* Banner Pembeda Edit vs Pergantian */}
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />
              <div className="space-y-0.5 leading-relaxed">
                <p className="font-semibold">
                  Fitur ini khusus untuk pergantian personil bidan.
                </p>
                <p className="text-[11px] text-amber-800">
                  Data <strong>{currentProfile.nama_bidan}</strong> akan disalin ke
                  arsip permanen (tidak dapat diedit atau dihapus). Untuk sekadar
                  mengoreksi data bidan yang masih bertugas, gunakan tombol{" "}
                  <strong>Edit Profil</strong>.
                </p>
              </div>
            </div>

            {errorMessage && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-red-600" />
                <span className="font-medium">{errorMessage}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {/* Tanggal Serah Terima & Alasan */}
              <div>
                <label
                  htmlFor="ganti-bidan-tanggal-selesai"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  Tanggal Serah Terima (WIB){" "}
                  <span className="text-red-500">*</span>
                </label>
                <DatepickerDMY
                  id="ganti-bidan-tanggal-selesai"
                  name="tanggal_selesai"
                  min={latestTanggalSelesai || undefined}
                  max={todayWib}
                  value={formData.tanggal_selesai}
                  onChange={(newVal) => {
                    setFormData((prev) => ({
                      ...prev,
                      tanggal_selesai: newVal,
                    }));
                    setErrorMessage(null);
                  }}
                  disabled={isSaving}
                  triggerClassName="h-10 rounded-xl text-sm"
                  placeholder="Pilih tanggal serah terima (HH/BB/TTTT)"
                />
                <span className="text-[10px] text-gray-400 mt-0.5 block">
                  {latestTanggalSelesai
                    ? `Minimal ${formatToDMY(latestTanggalSelesai)} dan maksimal hari ini (WIB).`
                    : "Menjadi tanggal akhir tugas bidan lama di arsip (maks hari ini WIB)."}
                </span>
              </div>

              <div>
                <label
                  htmlFor="ganti-bidan-alasan"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  Alasan / Catatan Pergantian{" "}
                  <span className="text-gray-400 font-normal">(Opsional)</span>
                </label>
                <Input
                  id="ganti-bidan-alasan"
                  name="alasan_pergantian"
                  value={formData.alasan_pergantian}
                  onChange={handleInputChange}
                  placeholder="Contoh: Mutasi tugas ke Puskesmas lain"
                  maxLength={255}
                  className="text-xs h-10"
                />
              </div>

              {/* Pemisah Identitas Bidan Baru */}
              <div className="md:col-span-2 pt-1 border-t border-gray-100">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                  Identitas Bidan Baru
                </p>
              </div>

              {/* NIK */}
              <div className="md:col-span-2">
                <label
                  htmlFor="ganti-bidan-nik"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  NIK Bidan Baru <span className="text-red-500">*</span>
                </label>
                <Input
                  id="ganti-bidan-nik"
                  name="nik"
                  value={formData.nik}
                  onChange={handleInputChange}
                  required
                  placeholder="Masukkan tepat 16 digit angka KTP"
                  maxLength={16}
                  className="font-mono text-xs"
                />
              </div>

              {/* Nama */}
              <div className="md:col-span-2">
                <label
                  htmlFor="ganti-bidan-nama"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  Nama Lengkap beserta Gelar{" "}
                  <span className="text-red-500">*</span>
                </label>
                <Input
                  id="ganti-bidan-nama"
                  name="nama_bidan"
                  value={formData.nama_bidan}
                  onChange={handleInputChange}
                  required
                  placeholder="Contoh: Siti Rahmawati, S.Tr.Keb"
                  maxLength={100}
                  className="text-xs"
                />
              </div>

              {/* Tanggal Lahir & Usia Preview */}
              <div>
                <label
                  htmlFor="ganti-bidan-tanggal-lahir"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  Tanggal Lahir <span className="text-red-500">*</span>
                </label>
                <DatepickerDMY
                  id="ganti-bidan-tanggal-lahir"
                  name="tanggal_lahir"
                  max={todayWib}
                  value={formData.tanggal_lahir}
                  onChange={(newVal) => {
                    setFormData((prev) => ({
                      ...prev,
                      tanggal_lahir: newVal,
                    }));
                    setErrorMessage(null);
                  }}
                  disabled={isSaving}
                  triggerClassName="h-10 rounded-xl text-sm"
                  placeholder="Pilih tanggal lahir (HH/BB/TTTT)"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Usia (Tahun, Otomatis)
                </label>
                <div className="relative">
                  <Input
                    value={hitungUsiaPreview(formData.tanggal_lahir)}
                    disabled
                    className="bg-gray-100/80 text-gray-500 cursor-not-allowed border-gray-200 text-xs pr-8 h-10"
                  />
                  <Lock className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                </div>
              </div>

              {/* No HP & Email */}
              <div>
                <label
                  htmlFor="ganti-bidan-no-hp"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  No. HP / WhatsApp <span className="text-red-500">*</span>
                </label>
                <Input
                  id="ganti-bidan-no-hp"
                  name="no_hp"
                  value={formData.no_hp}
                  onChange={handleInputChange}
                  required
                  placeholder="Contoh: 081234567890"
                  maxLength={15}
                  className="text-xs"
                />
              </div>

              <div>
                <label
                  htmlFor="ganti-bidan-email"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  Email Baru (Login &amp; Publik){" "}
                  <span className="text-red-500">*</span>
                </label>
                <Input
                  id="ganti-bidan-email"
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleInputChange}
                  required
                  placeholder="Contoh: bidan.baru@sehat.id"
                  maxLength={150}
                  className="text-xs"
                />
                <span className="text-[10px] text-amber-700 mt-0.5 block">
                  Email login akun modul Bidan akan otomatis mengikuti email ini.
                </span>
              </div>

              {/* Alamat & RT/RW */}
              <div>
                <label
                  htmlFor="ganti-bidan-alamat"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  Alamat Domisili <span className="text-red-500">*</span>
                </label>
                <Input
                  id="ganti-bidan-alamat"
                  name="alamat"
                  value={formData.alamat}
                  onChange={handleInputChange}
                  required
                  placeholder="Contoh: Jl. Desa Majasari No. 10"
                  maxLength={255}
                  className="text-xs"
                />
              </div>

              <div>
                <label
                  htmlFor="ganti-bidan-rt-rw"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  RT / RW <span className="text-red-500">*</span>
                </label>
                <Input
                  id="ganti-bidan-rt-rw"
                  name="rt_rw"
                  value={formData.rt_rw}
                  onChange={handleInputChange}
                  required
                  placeholder="01/05"
                  maxLength={10}
                  className="text-xs font-mono"
                />
                <span className="text-[10px] text-gray-400 mt-0.5 block">
                  Wajib mengacu pada wilayah RT/RW aktif.
                </span>
              </div>

              {/* Foto Profil Bidan Baru (Wajib mulai kosong, tidak mewarisi foto lama) */}
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Foto Profil Bidan Baru (.jpg, .png, maks 1 MB — Opsional)
                </label>
                {previewUrl && isSafePreviewSrc(previewUrl) ? (
                  <div className="flex items-center gap-3 p-2.5 rounded-xl border border-gray-200 bg-gray-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previewUrl}
                      alt="Preview Foto Bidan Baru"
                      className="h-16 w-16 rounded-xl aspect-square object-cover border border-gray-300"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-gray-800 truncate">
                        {selectedFile?.name || "Foto baru terpilih"}
                      </p>
                      <label className="text-[11px] text-emerald-700 hover:underline cursor-pointer">
                        Ganti foto baru
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                      aria-label="Hapus pilihan foto baru"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-xl p-4 cursor-pointer hover:border-emerald-400 hover:bg-emerald-50/20 transition-all duration-200">
                    <div className="flex items-center gap-2 text-gray-600 text-xs font-medium">
                      <Upload className="h-4 w-4 text-emerald-600" />
                      <span>Unggah foto profil bidan baru (opsional)</span>
                    </div>
                    <span className="text-[10px] text-gray-400 mt-1 text-center">
                      Bila dikosongkan, bidan baru memakai avatar placeholder
                      (tidak mewarisi foto bidan lama).
                    </span>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Opsi Keamanan Akun & Notifikasi */}
              <div className="md:col-span-2 pt-2 border-t border-gray-100 space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                  Keamanan Akun &amp; Perangkat Lama
                </p>

                {/* Checkbox Cabut Push Lama (Default aktif) */}
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-200 bg-gray-50/70 cursor-pointer hover:bg-gray-50 transition-colors">
                  <input
                    id="checkbox-cabut-push-lama"
                    type="checkbox"
                    checked={cabutPushLama}
                    onChange={(e) => setCabutPushLama(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <div className="text-xs leading-relaxed">
                    <span className="font-semibold text-gray-800 flex items-center gap-1.5">
                      <BellOff className="h-3.5 w-3.5 text-emerald-600" />
                      Cabut notifikasi push pada perangkat lama
                    </span>
                    <span className="text-[11px] text-gray-500 block mt-0.5">
                      Direkomendasikan agar perangkat milik bidan sebelumnya
                      tidak terus menerima notifikasi operasional Posyandu.
                    </span>
                  </div>
                </label>

                {/* Checkbox Opsional Ganti Kata Sandi Baru */}
                <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 space-y-3">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      id="checkbox-ganti-password-baru"
                      type="checkbox"
                      checked={gantiPasswordBaru}
                      onChange={(e) => {
                        setGantiPasswordBaru(e.target.checked);
                        setErrorMessage(null);
                      }}
                      className="mt-0.5 h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="text-xs leading-relaxed">
                      <span className="font-semibold text-gray-800 flex items-center gap-1.5">
                        <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
                        Ganti kata sandi akun modul Bidan sekarang{" "}
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                          Direkomendasikan
                        </span>
                      </span>
                      <span className="text-[11px] text-gray-500 block mt-0.5">
                        Opsional. Mengatur kata sandi baru untuk bidan pengganti
                        agar akses akun tetap aman.
                      </span>
                    </div>
                  </label>

                  {gantiPasswordBaru && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-gray-200/80">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="ganti-bidan-password-baru"
                          className="block text-xs font-semibold text-gray-700"
                        >
                          Kata Sandi Baru{" "}
                          <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <Input
                            id="ganti-bidan-password-baru"
                            type={showPasswordBaru ? "text" : "password"}
                            value={passwordBaru}
                            onChange={(e) => {
                              setPasswordBaru(e.target.value);
                              setErrorMessage(null);
                            }}
                            placeholder="Minimal 8 karakter kombinasi"
                            className="pr-9 text-xs h-10 bg-white"
                          />
                          <button
                            type="button"
                            aria-label={
                              showPasswordBaru
                                ? "Sembunyikan kata sandi baru"
                                : "Tampilkan kata sandi baru"
                            }
                            onClick={() =>
                              setShowPasswordBaru((prev) => !prev)
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                          >
                            {showPasswordBaru ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="ganti-bidan-konfirmasi-password-baru"
                          className="block text-xs font-semibold text-gray-700"
                        >
                          Konfirmasi Kata Sandi Baru{" "}
                          <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <Input
                            id="ganti-bidan-konfirmasi-password-baru"
                            type={
                              showKonfirmasiPasswordBaru ? "text" : "password"
                            }
                            value={konfirmasiPasswordBaru}
                            onChange={(e) => {
                              setKonfirmasiPasswordBaru(e.target.value);
                              setErrorMessage(null);
                            }}
                            placeholder="Ulangi kata sandi baru"
                            className={`pr-9 text-xs h-10 bg-white ${
                              isKonfirmasiBaruMismatch
                                ? "border-red-400 focus-visible:ring-red-400"
                                : ""
                            }`}
                          />
                          <button
                            type="button"
                            aria-label={
                              showKonfirmasiPasswordBaru
                                ? "Sembunyikan konfirmasi kata sandi baru"
                                : "Tampilkan konfirmasi kata sandi baru"
                            }
                            onClick={() =>
                              setShowKonfirmasiPasswordBaru((prev) => !prev)
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                          >
                            {showKonfirmasiPasswordBaru ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                        {isKonfirmasiBaruMismatch && (
                          <p className="text-[10px] text-red-600 font-medium">
                            Konfirmasi belum sama dengan kata sandi baru.
                          </p>
                        )}
                        {isKonfirmasiBaruValid && (
                          <p className="text-[10px] text-emerald-700 font-medium flex items-center gap-1">
                            <Check className="h-3 w-3" />
                            Konfirmasi kata sandi cocok.
                          </p>
                        )}
                      </div>

                      {/* Daftar Kriteria Kompleksitas */}
                      <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                        {complexity.criteriaResults.map((c) => (
                          <div
                            key={c.id}
                            className={`flex items-center gap-1.5 text-[11px] ${
                              c.met
                                ? "text-emerald-700 font-medium"
                                : "text-gray-500"
                            }`}
                          >
                            <span
                              className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                                c.met
                                  ? "border-emerald-500 bg-emerald-500 text-white"
                                  : "border-gray-300 bg-white"
                              }`}
                            >
                              {c.met && <Check className="h-2.5 w-2.5" />}
                            </span>
                            <span>{c.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </form>
        ) : (
          <form
            id="ganti-bidan-step2-form"
            onSubmit={handleConfirmSubmit}
            className="space-y-4"
          >
            {/* Indikator Tahapan */}
            <div className="flex items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-1 border border-emerald-200">
                <Check className="h-3 w-3" />
                1. Data Bidan Baru
              </span>
              <span className="h-px flex-1 bg-amber-300" />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 text-amber-900 px-2.5 py-1">
                2. Ringkasan &amp; Otorisasi
              </span>
            </div>

            {errorMessage && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-red-600" />
                <span className="font-medium">{errorMessage}</span>
              </div>
            )}

            {/* Peringatan Keras Dampak Login */}
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-xs text-red-900">
              <ShieldAlert className="h-5 w-5 mt-0.5 shrink-0 text-red-600" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-bold">
                  Peringatan Perubahan Akses Login Modul Bidan
                </p>
                <p className="text-[11px] text-red-800">
                  {isEmailChanged ? (
                    <>
                      <strong>
                        Email login akun modul Bidan akan berubah
                      </strong>{" "}
                      dari{" "}
                      <span className="font-mono font-semibold break-all">
                        {currentProfile.email}
                      </span>{" "}
                      menjadi{" "}
                      <span className="font-mono font-semibold break-all">
                        {formData.email.trim()}
                      </span>
                      .{" "}
                    </>
                  ) : (
                    <>
                      Email login akun modul Bidan tetap{" "}
                      <span className="font-mono font-semibold break-all">
                        {formData.email.trim()}
                      </span>
                      .{" "}
                    </>
                  )}
                  Sesi login yang sedang aktif di perangkat lain baru akan
                  berakhir ketika pengguna melakukan logout atau masa berlaku
                  sesi (JWT) berakhir.
                </p>
              </div>
            </div>

            {/* Ringkasan Serah Terima: Lama -> Baru */}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-3.5 space-y-2 text-xs min-w-0">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-gray-200 text-gray-700 text-[10px] font-bold uppercase tracking-wider">
                  Diarsipkan (Hanya Baca)
                </span>
                <p className="font-bold text-gray-900 text-sm leading-snug break-words">
                  {currentProfile.nama_bidan}
                </p>
                <div className="space-y-1 text-[11px] text-gray-600">
                  <p className="font-mono">NIK: {currentProfile.nik}</p>
                  <p className="break-all">Email: {currentProfile.email}</p>
                  <p className="font-mono">No. HP: {currentProfile.no_hp}</p>
                  <p>
                    RT/RW: {currentProfile.rt_rw} • Akhir tugas:{" "}
                    <strong>{formatToDMY(formData.tanggal_selesai)}</strong>
                  </p>
                  <p className="text-emerald-700 font-medium">
                    Foto lama tetap disimpan utuh di arsip.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-center text-amber-600">
                <ArrowRight className="h-5 w-5 rotate-90 md:rotate-0" />
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2 text-xs min-w-0">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider">
                  Bidan Aktif Baru
                </span>
                <div className="flex items-center gap-2.5">
                  <div className="h-10 w-10 rounded-lg overflow-hidden border border-emerald-200 bg-white flex items-center justify-center shrink-0">
                    {previewUrl && isSafePreviewSrc(previewUrl) ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={previewUrl}
                        alt="Foto bidan baru"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <UserRound className="h-5 w-5 text-emerald-700 stroke-[1.5]" />
                    )}
                  </div>
                  <p className="font-bold text-gray-900 text-sm leading-snug break-words min-w-0">
                    {formData.nama_bidan.trim()}
                  </p>
                </div>
                <div className="space-y-1 text-[11px] text-gray-700">
                  <p className="font-mono">NIK: {formData.nik.trim()}</p>
                  <p className="break-all">Email: {formData.email.trim()}</p>
                  <p className="font-mono">No. HP: {formData.no_hp.trim()}</p>
                  <p>
                    RT/RW: {formData.rt_rw.trim()} • Foto:{" "}
                    {selectedFile ? "Foto baru diunggah" : "Avatar placeholder"}
                  </p>
                </div>
              </div>
            </div>

            {/* Rincian Opsi & Sinkronisasi */}
            <div className="rounded-xl border border-gray-200 bg-white p-3.5 space-y-2 text-[11px] text-gray-600">
              <p className="font-semibold text-gray-800 text-xs">
                Cakupan Sinkronisasi Otomatis &amp; Keamanan:
              </p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 list-disc list-inside">
                <li>Foto &amp; nama di sidebar/header Bidan</li>
                <li>Kartu kontak resmi di Landing Page</li>
                <li>Struktur organisasi PKD/FKD &amp; organogram</li>
                <li>Nama bidan untuk ekspor PDF berikutnya</li>
                <li>
                  Kata sandi akun:{" "}
                  <strong className="text-gray-800">
                    {gantiPasswordBaru ? "Diperbarui ke sandi baru" : "Tetap sama"}
                  </strong>
                </li>
                <li>
                  Notifikasi push lama:{" "}
                  <strong className="text-gray-800">
                    {cabutPushLama ? "Dicabut otomatis" : "Tidak dicabut"}
                  </strong>
                </li>
              </ul>
              {formData.alasan_pergantian.trim() && (
                <p className="pt-1.5 border-t border-gray-100 text-gray-700 break-words">
                  <strong>Catatan pergantian:</strong>{" "}
                  {formData.alasan_pergantian.trim()}
                </p>
              )}
            </div>

            {/* Verifikasi Kata Sandi Akun Saat Ini */}
            <div className="space-y-1.5 pt-1">
              <label
                htmlFor="ganti-bidan-password-konfirmasi"
                className="block text-xs font-semibold text-gray-800"
              >
                Masukkan Kata Sandi Akun Saat Ini untuk Otorisasi{" "}
                <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Input
                  id="ganti-bidan-password-konfirmasi"
                  type={showPasswordKonfirmasi ? "text" : "password"}
                  value={passwordKonfirmasi}
                  onChange={(e) => {
                    setPasswordKonfirmasi(e.target.value);
                    setErrorMessage(null);
                  }}
                  placeholder="Kata sandi akun modul Bidan saat ini"
                  required
                  className="pr-10 text-xs h-10"
                />
                <button
                  type="button"
                  aria-label={
                    showPasswordKonfirmasi
                      ? "Sembunyikan kata sandi otorisasi"
                      : "Tampilkan kata sandi otorisasi"
                  }
                  onClick={() =>
                    setShowPasswordKonfirmasi((prev) => !prev)
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPasswordKonfirmasi ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="text-[10px] text-gray-500">
                Data arsip bersifat permanen (hanya baca) dan tidak dapat
                dihapus maupun diubah setelah proses disimpan.
              </p>
            </div>
          </form>
        )}
      </Modal>

      {/* ── Pop-Up Sukses Pergantian Bidan ── */}
      <Modal
        isOpen={isOpen && showSuccessModal}
        onClose={handleCloseSuccessModal}
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        size="max-w-sm"
        className="text-center"
      >
        <div className="flex flex-col items-center justify-center p-0 space-y-3 animate-in fade-in zoom-in-95 duration-200">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm">
            <CheckCircle2 className="h-8 w-8 stroke-[2]" />
          </div>

          <div className="space-y-1">
            <h4
              id="ganti-bidan-success-title"
              className="text-base font-bold text-gray-900"
            >
              Pergantian bidan berhasil
            </h4>
            <p className="text-xs text-gray-600 leading-relaxed max-w-xs">
              Data bidan sebelumnya telah diarsipkan secara otomatis ke{" "}
              <strong>Riwayat Bidan Sebelumnya</strong>. Profil aktif, struktur
              organisasi, kontak Landing Page, dan email login telah
              diselaraskan ke{" "}
              <strong>{savedProfile?.nama_bidan || "bidan baru"}</strong>.
            </p>
            {(gantiPasswordBaru || cabutPushLama) && (
              <p className="text-[11px] text-emerald-700 pt-1">
                {gantiPasswordBaru
                  ? "Kata sandi akun berhasil diperbarui. "
                  : ""}
                {cabutPushLama
                  ? "Notifikasi push perangkat lama telah dicabut."
                  : ""}
              </p>
            )}
          </div>

          <div className="pt-2 w-full">
            <Button
              id="ganti-bidan-success-btn"
              type="button"
              variant="default"
              onClick={handleCloseSuccessModal}
              className="w-full text-xs h-10 rounded-xl font-semibold shadow-sm"
            >
              Selesai
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
