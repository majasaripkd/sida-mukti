"use client";

import React, { useState, useEffect } from "react";
import { Upload, X, AlertCircle, Lock, CheckCircle2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import { updateBidanProfileAction } from "@/server/actions";
import {
  validateFotoBidanFile,
} from "@/lib/validations/bidan";
import type { BidanWithDerived } from "@/server/bidan-profile";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: BidanWithDerived | null;
  onSuccess: (updatedProfile: BidanWithDerived) => void;
}

/**
 * Modal Pop-up Edit Profil Bidan — Dokumen Spesifik §5.1, §5.2, §5.3, Global 03 §17.2, §18.1.
 *
 * - Membuka pop-up Edit dengan overlay semi-transparan (§18.1).
 * - Menampilkan seluruh field data yang tersedia sesuai konteks profil Bidan (§17.2).
 * - Field identitas derived mengikuti aturan locked/read-only:
 *   - Usia (dihitung otomatis dari tanggal lahir)
 *   - ID (disembunyikan dari tampilan)
 * - Field yang dapat diubah:
 *   - NIK (16 digit angka KTP)
 *   - Nama Bidan
 *   - Tanggal Lahir
 *   - Alamat
 *   - RT/RW
 *   - No. HP
 *   - Email
 *   - Foto Profil (.jpg, .png, maks 1 MB)
 * - Tombol aksi Simpan dan Kembali ditempatkan di pojok kanan bawah (§17.2).
 */
export function EditProfileModal({
  isOpen,
  onClose,
  profile,
  onSuccess,
}: EditProfileModalProps) {
  const [formData, setFormData] = useState({
    nik: "",
    nama_bidan: "",
    tanggal_lahir: "",
    alamat: "",
    rt_rw: "",
    no_hp: "",
    email: "",
    foto_profil: "" as string | null,
  });

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [savedProfile, setSavedProfile] = useState<BidanWithDerived | null>(null);

  useEffect(() => {
    if (profile && isOpen && !showSuccessModal) {
      const birthDateStr = profile.tanggal_lahir
        ? new Date(profile.tanggal_lahir).toISOString().split("T")[0]
        : "";

      setFormData({
        nik: profile.nik || "",
        nama_bidan: profile.nama_bidan,
        tanggal_lahir: birthDateStr || "",
        alamat: profile.alamat,
        rt_rw: profile.rt_rw,
        no_hp: profile.no_hp,
        email: profile.email,
        foto_profil: profile.foto_profil,
      });

      setSelectedFile(null);
      setPreviewUrl(profile.foto_profil || null);
      setErrorMessage(null);
    }
  }, [profile, isOpen, showSuccessModal]);

  // Reset state sukses saat modal ditutup dari luar
  useEffect(() => {
    if (!isOpen) {
      setShowSuccessModal(false);
      setSavedProfile(null);
    }
  }, [isOpen]);

  // Bersihkan object URL saat modal ditutup atau preview berganti
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Hitung usia otomatis (derived preview) saat tanggal lahir diisi/diubah
  const hitungUsiaPreview = (tglLahir: string): string => {
    if (!tglLahir) {
      return profile?.usia !== undefined ? `${profile.usia} Tahun` : "-";
    }
    const birth = new Date(tglLahir);
    if (isNaN(birth.getTime())) return "-";
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
      age--;
    }
    return age >= 0 ? `${age} Tahun` : "-";
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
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
    setFormData((prev) => ({ ...prev, foto_profil: null }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    setIsSaving(true);
    setErrorMessage(null);

    const trimmedNik = formData.nik.trim();
    if (!/^\d{16}$/.test(trimmedNik)) {
      setErrorMessage("NIK Bidan harus berjumlah tepat 16 digit angka.");
      setIsSaving(false);
      return;
    }

    try {
      const submitData = new FormData();
      submitData.append("nik", trimmedNik);
      submitData.append("nama_bidan", formData.nama_bidan.trim());
      submitData.append("tanggal_lahir", formData.tanggal_lahir);
      submitData.append("alamat", formData.alamat.trim());
      submitData.append("rt_rw", formData.rt_rw.trim());
      submitData.append("no_hp", formData.no_hp.trim());
      submitData.append("email", formData.email.trim());

      if (selectedFile) {
        submitData.append("foto_file", selectedFile);
      } else if (formData.foto_profil === null) {
        submitData.append("foto_profil", "");
      } else if (formData.foto_profil) {
        submitData.append("foto_profil", formData.foto_profil);
      }

      const res = await updateBidanProfileAction(submitData);

      if (!res.success || !res.data) {
        setErrorMessage(res.error || "Gagal memperbarui profil Bidan.");
        setIsSaving(false);
        return;
      }

      setSavedProfile(res.data);
      setShowSuccessModal(true);

      // Sinkronisasi data real-time ke Landing Page dan window/tab lain
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("sida_mukti_bidan_updated"));
        try {
          localStorage.setItem("sida_mukti_bidan_sync_ts", Date.now().toString());
        } catch {
          // Ignore localStorage errors
        }
      }
    } catch (err) {
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat menyimpan data profil.",
          "bidan/user/edit-profile",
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

  return (
    <>
      <Modal
        isOpen={isOpen && !showSuccessModal}
        onClose={onClose}
        title="Edit Profil Bidan"
        description="Perbarui informasi data diri Bidan desa, kontak landing page, dan email akun login."
        size="lg"
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        footer={
          <div className="flex justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSaving}
            >
              Kembali
            </Button>
            <Button
              type="submit"
              form="edit-profile-form"
              variant="default"
              disabled={isSaving}
              isLoading={isSaving}
              loadingLabel="Menyimpan..."
            >
              Simpan
            </Button>
          </div>
        }
      >
        <form id="edit-profile-form" onSubmit={handleSubmit} className="space-y-4">
          {errorMessage && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs animate-in fade-in duration-200">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-red-600" />
              <span className="font-medium">{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Field NIK Bidan (Dapat diedit) — ID Bidan disembunyikan dari tampilan */}
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                NIK Bidan <span className="text-red-500">*</span>
              </label>
              <Input
                name="nik"
                value={formData.nik}
                onChange={handleInputChange}
                required
                placeholder="Contoh: 3303010101850001"
                maxLength={16}
                className="font-mono text-xs"
              />
              <span className="text-[10px] text-gray-400 mt-0.5 block">
                Tepat 16 digit angka KTP penanggung jawab Bidan.
              </span>
            </div>

            {/* Nama Bidan (Label "Nama" / Nama Bidan) */}
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Nama Lengkap beserta Gelar <span className="text-red-500">*</span>
              </label>
              <Input
                name="nama_bidan"
                value={formData.nama_bidan}
                onChange={handleInputChange}
                required
                placeholder="Contoh: Bidan Desa Majasari, A.Md.Keb"
                maxLength={100}
                className="text-xs"
              />
            </div>

            {/* Tanggal Lahir & Usia (Usia Derived/Locked) */}
            <div>
              <label htmlFor="edit-bidan-tanggal-lahir" className="block text-xs font-semibold text-gray-700 mb-1">
                Tanggal Lahir <span className="text-red-500">*</span>
              </label>
              <DatepickerDMY
                id="edit-bidan-tanggal-lahir"
                name="tanggal_lahir"
                max={new Date().toISOString().split("T")[0]}
                value={formData.tanggal_lahir}
                onChange={(newVal) => {
                  setFormData((prev) => ({ ...prev, tanggal_lahir: newVal }));
                  setErrorMessage(null);
                }}
                disabled={isSaving}
                hasError={Boolean(errorMessage && !formData.tanggal_lahir)}
                triggerClassName="h-10 rounded-xl text-sm"
                placeholder="Pilih tanggal lahir (HH/BB/TTTT)"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Usia (Tahun, Derived)
              </label>
              <div className="relative">
                <Input
                  value={hitungUsiaPreview(formData.tanggal_lahir)}
                  disabled
                  className="bg-gray-100/80 text-gray-500 cursor-not-allowed border-gray-200 text-xs pr-8"
                />
                <Lock className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
              </div>
            </div>

            {/* Kontak: No. HP & Email (Sinkronisasi Landing Page & Akun Modul) */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                No. HP / WhatsApp <span className="text-red-500">*</span>
              </label>
              <Input
                name="no_hp"
                value={formData.no_hp}
                onChange={handleInputChange}
                required
                placeholder="Contoh: 081234567890"
                maxLength={15}
                className="text-xs"
              />
              <span className="text-[10px] text-gray-400 mt-0.5 block">
                Tersinkronisasi otomatis ke Kontak Beranda Landing Page.
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Email Bidan <span className="text-red-500">*</span>
              </label>
              <Input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleInputChange}
                required
                placeholder="Contoh: bidan@sehat.id"
                maxLength={150}
                className="text-xs"
              />
              <span className="text-[10px] text-gray-400 mt-0.5 block">
                Tersinkronisasi dua arah ke akun modul & Landing Page.
              </span>
            </div>

            {/* Domisili: Alamat & RT/RW */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Alamat Domisili <span className="text-red-500">*</span>
              </label>
              <Input
                name="alamat"
                value={formData.alamat}
                onChange={handleInputChange}
                required
                placeholder="Contoh: Jl. Purbalingga - Klampok, Majasari"
                maxLength={255}
                className="text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                RT / RW <span className="text-red-500">*</span>
              </label>
              <Input
                name="rt_rw"
                value={formData.rt_rw}
                onChange={handleInputChange}
                required
                placeholder="01/05"
                maxLength={10}
                className="text-xs"
              />
            </div>

            {/* Foto Profil Upload / Preview (§5.3) */}
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Foto Profil Bidan (.jpg, .png, maks 1 MB)
              </label>
              {previewUrl ? (
                <div className="flex items-center gap-3 p-2.5 rounded-xl border border-gray-200 bg-gray-50">
                  <img
                    src={previewUrl}
                    alt="Preview Foto Profil"
                    className="h-16 w-16 rounded-xl aspect-square object-cover border border-gray-300"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-gray-800 truncate">
                      {selectedFile?.name || "Foto profil saat ini"}
                    </p>
                    <label className="text-[11px] text-green-600 hover:underline cursor-pointer">
                      Ganti foto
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
                    aria-label="Hapus foto profil"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-xl p-4 cursor-pointer hover:border-green-400 hover:bg-green-50/20 transition-all duration-200">
                  <div className="flex items-center gap-2 text-gray-500 text-xs font-medium">
                    <Upload className="h-4 w-4 text-green-600" />
                    <span>Unggah foto profil Bidan</span>
                  </div>
                  <span className="text-[10px] text-gray-400 mt-1">
                    Format .jpg atau .png, maksimal 1 MB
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
          </div>

        </form>
      </Modal>

      {/* ── Pop-Up Sukses Edit Profil Bidan ── */}
      <Modal
        isOpen={isOpen && showSuccessModal}
        onClose={handleCloseSuccessModal}
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        size="max-w-xs"
        className="text-center"
      >
        <div className="flex flex-col items-center justify-center p-0 space-y-3 animate-in fade-in zoom-in-95 duration-200">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm animate-in zoom-in-90 duration-200">
            <CheckCircle2 className="h-8 w-8 stroke-[2]" />
          </div>

          <div className="space-y-1">
            <h4
              id="edit-profile-success-title"
              className="text-base font-bold text-gray-900"
            >
              Data berhasil diperbarui
            </h4>
            <p className="text-xs text-gray-500 leading-relaxed max-w-xs">
              Perubahan data profil Bidan berhasil disimpan ke dalam sistem.
            </p>
          </div>

          <div className="pt-2 w-full">
            <Button
              id="edit-profile-success-btn"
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
