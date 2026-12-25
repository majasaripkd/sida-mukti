"use client";

import React, { useState, useEffect, useRef } from "react";
import { Upload, X, AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import { createKaderAction, checkNikKaderUniquenessAction } from "@/server/actions";
import { cn } from "@/lib/utils";
import {
  KATEGORI_KADER_VALUES,
  MAX_FOTO_KADER_SIZE,
  ALLOWED_FOTO_KADER_EXTENSIONS,
  ERROR_FOTO_KADER_SIZE,
  ERROR_FOTO_KADER_FORMAT,
  type KategoriKader,
} from "@/lib/validations/kader";
import { TIMEZONE_CANONICAL } from "@/lib/usia";
import type { KaderWithDerived } from "@/server/kader";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";

function todayJakartaStr(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE_CANONICAL,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

interface TambahKaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newKader: KaderWithDerived) => void;
}

export function TambahKaderModal({
  isOpen,
  onClose,
  onSuccess,
}: TambahKaderModalProps) {
  const [formData, setFormData] = useState({
    nik: "",
    nama_kader: "",
    jabatan: "",
    kategori_kader: "" as "" | KategoriKader,
    tanggal_lahir: "",
    rt_rw: "",
    no_hp: "",
    status_keaktifan_kader: "Aktif",
  });

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [savedKader, setSavedKader] = useState<KaderWithDerived | null>(null);

  // Real-time debounced NIK uniqueness check
  const [nikChecking, setNikChecking] = useState(false);
  const [nikError, setNikError] = useState<string | null>(null);
  const [nikValid, setNikValid] = useState(true);
  const nikTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Reset form when modal opens/closes
  useEffect(() => {
    if (isOpen) {
      setFormData({
        nik: "",
        nama_kader: "",
        jabatan: "",
        kategori_kader: "",
        tanggal_lahir: "",
        rt_rw: "",
        no_hp: "",
        status_keaktifan_kader: "Aktif",
      });
      setSelectedFile(null);
      setPreviewUrl(null);
      setErrorMessage(null);
      setNikError(null);
      setNikValid(true);
      setNikChecking(false);
      setShowSuccessModal(false);
      setSavedKader(null);
    } else {
      setShowSuccessModal(false);
      setSavedKader(null);
    }
  }, [isOpen]);

  // Clean up object URL on unmount or file change
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Real-time NIK debounced validation
  useEffect(() => {
    if (!isOpen) return;

    const trimmed = formData.nik.trim();
    if (!trimmed) {
      setNikError(null);
      setNikValid(true);
      setNikChecking(false);
      return;
    }

    if (!/^\d+$/.test(trimmed)) {
      setNikError("NIK hanya boleh berisi angka.");
      setNikValid(false);
      setNikChecking(false);
      return;
    }

    if (trimmed.length !== 16) {
      setNikError("NIK harus berjumlah tepat 16 digit angka.");
      setNikValid(false);
      setNikChecking(false);
      return;
    }

    setNikChecking(true);
    setNikError(null);
    setNikValid(false);

    if (nikTimeoutRef.current) {
      clearTimeout(nikTimeoutRef.current);
    }

    nikTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await checkNikKaderUniquenessAction(trimmed);
        if (res.isUnique) {
          setNikValid(true);
          setNikError(null);
        } else {
          setNikValid(false);
          setNikError(res.message || "NIK sudah terdaftar.");
        }
      } catch {
        setNikValid(false);
        setNikError("Gagal memeriksa keunikan NIK.");
      } finally {
        setNikChecking(false);
      }
    }, 400);

    return () => {
      if (nikTimeoutRef.current) {
        clearTimeout(nikTimeoutRef.current);
      }
    };
  }, [formData.nik, isOpen]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size (max 1 MB per _Global/02.md §6.9)
    if (file.size > MAX_FOTO_KADER_SIZE) {
      setErrorMessage(ERROR_FOTO_KADER_SIZE);
      return;
    }

    // Validate extension
    const lowerName = file.name.toLowerCase();
    const hasValidExt = ALLOWED_FOTO_KADER_EXTENSIONS.some((ext) =>
      lowerName.endsWith(ext)
    );
    if (!hasValidExt) {
      setErrorMessage(ERROR_FOTO_KADER_FORMAT);
      return;
    }

    setErrorMessage(null);
    setSelectedFile(file);
    if (previewUrl && previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    if (previewUrl && previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    // Basic frontend checks
    if (
      !formData.nama_kader.trim() ||
      !formData.jabatan.trim() ||
      !formData.kategori_kader ||
      !formData.rt_rw.trim()
    ) {
      setErrorMessage("Semua kolom wajib diisi.");
      return;
    }

    if (formData.nik.trim() && !nikValid) {
      setErrorMessage(nikError || "NIK kader tidak valid atau sudah terdaftar.");
      return;
    }

    setIsSaving(true);
    try {
      const dataPayload = new FormData();
      dataPayload.append("nik", formData.nik.trim());
      dataPayload.append("nama_kader", formData.nama_kader.trim());
      dataPayload.append("jabatan", formData.jabatan.trim());
      dataPayload.append("kategori_kader", formData.kategori_kader);
      if (formData.tanggal_lahir) {
        dataPayload.append("tanggal_lahir", formData.tanggal_lahir);
      }
      dataPayload.append("rt_rw", formData.rt_rw.trim());
      if (formData.no_hp.trim()) {
        dataPayload.append("no_hp", formData.no_hp.trim());
      }
      dataPayload.append("status_keaktifan_kader", formData.status_keaktifan_kader);

      if (selectedFile) {
        dataPayload.append("foto_file", selectedFile);
      }

      const res = await createKaderAction(dataPayload);
      if (res.success && res.data) {
        setSavedKader(res.data);
        setShowSuccessModal(true);
      } else {
        setErrorMessage(res.error || "Gagal menambahkan data kader.");
      }
    } catch (err) {
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan pada server.",
          "bidan/user/tambah-kader",
        )
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCloseSuccessModal = () => {
    setShowSuccessModal(false);
    if (savedKader) {
      onSuccess(savedKader);
    }
    onClose();
  };

  const isSubmitDisabled =
    isSaving ||
    !formData.nama_kader.trim() ||
    !formData.jabatan.trim() ||
    !formData.kategori_kader ||
    !formData.rt_rw.trim() ||
    (Boolean(formData.nik.trim()) && !nikValid) ||
    nikChecking;

  return (
    <Modal
      isOpen={isOpen}
      onClose={showSuccessModal ? handleCloseSuccessModal : onClose}
      panelKey={showSuccessModal ? "tambah-kader-success" : "tambah-kader-form"}
      panelAnimationClassName={showSuccessModal ? "modal-confirm-pop-in" : undefined}
      title={showSuccessModal ? undefined : "Tambah Data Kader"}
      hideCloseButton={true}
      closeOnBackdropClick={false}
      closeOnEsc={false}
      size={showSuccessModal ? "max-w-xs" : "max-w-lg"}
      footer={
        showSuccessModal ? undefined : (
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
              form="tambah-kader-form"
              variant="default"
              disabled={isSubmitDisabled}
              isLoading={isSaving}
              loadingLabel="Menyimpan..."
            >
              Simpan
            </Button>
          </div>
        )
      }
      className={showSuccessModal ? "text-center" : undefined}
    >
      {showSuccessModal ? (
        /* ── Pop-Up Sukses Tambah Data Kader ── */
        <div className="flex flex-col items-center justify-center p-0 space-y-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm modal-confirm-icon-in">
            <CheckCircle2 className="h-8 w-8 stroke-[2]" />
          </div>

          <div className="space-y-1">
            <h4
              id="tambah-kader-success-title"
              className="text-base font-bold text-gray-900"
            >
              Data kader berhasil ditambahkan
            </h4>
            <p className="text-xs text-gray-500 leading-relaxed max-w-xs">
              Data kader baru berhasil disimpan ke dalam sistem.
            </p>
          </div>

          <div className="pt-2 w-full">
            <Button
              id="tambah-kader-success-btn"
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
        <form id="tambah-kader-form" onSubmit={handleSubmit} className="flex flex-col space-y-4 px-1.5 py-1">
          {errorMessage && (
            <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs font-medium text-red-600 border border-red-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="space-y-3.5">
            {/* NIK Field */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                NIK (Opsional)
              </label>
              <div className="relative">
                <Input
                  type="text"
                  maxLength={16}
                  placeholder="Contoh: 3303012345670001"
                  value={formData.nik}
                  onChange={(e) => setFormData({ ...formData, nik: e.target.value })}
                  className={nikError ? "border-red-400 focus-visible:ring-red-400" : ""}
                />
                <div className="absolute right-3 top-2.5">
                  {nikChecking && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
                  {!nikChecking && Boolean(formData.nik.trim()) && nikValid && <CheckCircle2 className="h-4 w-4 text-green-600" />}
                  {!nikChecking && nikError && <AlertCircle className="h-4 w-4 text-red-500" />}
                </div>
              </div>
              {nikError && (
                <p className="mt-1 text-xs text-red-500 font-medium">{nikError}</p>
              )}
              {!nikError && Boolean(formData.nik.trim()) && nikValid && (
                <p className="mt-1 text-xs text-green-600 font-medium">NIK tersedia dan valid.</p>
              )}
            </div>

            {/* Nama Lengkap */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Nama Lengkap <span className="text-red-500">*</span>
              </label>
              <Input
                type="text"
                maxLength={100}
                placeholder="Nama lengkap kader"
                value={formData.nama_kader}
                onChange={(e) => setFormData({ ...formData, nama_kader: e.target.value })}
                required
              />
            </div>

            {/* Jabatan */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Jabatan <span className="text-red-500">*</span>
              </label>
              <Input
                type="text"
                maxLength={50}
                placeholder="Contoh: Ketua, Sekretaris, Anggota"
                value={formData.jabatan}
                onChange={(e) => setFormData({ ...formData, jabatan: e.target.value })}
                required
              />
            </div>

            {/* Kategori Kader */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Kategori Kader <span className="text-red-500">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {KATEGORI_KADER_VALUES.map((kategori) => (
                  <button
                    key={kategori}
                    type="button"
                    onClick={() => setFormData({ ...formData, kategori_kader: kategori })}
                    className={cn(
                      "flex items-center justify-center gap-2 py-2 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer",
                      formData.kategori_kader === kategori
                        ? "bg-emerald-50 border-emerald-300 text-emerald-700 ring-2 ring-emerald-200"
                        : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
                    )}
                  >
                    {kategori}
                  </button>
                ))}
              </div>
            </div>

            {/* Tanggal Lahir & RT/RW (2 kolom) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="tambah-kader-tanggal-lahir" className="block text-xs font-semibold text-gray-700 mb-1">
                  Tanggal Lahir (Opsional)
                </label>
                <DatepickerDMY
                  id="tambah-kader-tanggal-lahir"
                  name="tanggal_lahir"
                  max={todayJakartaStr()}
                  value={formData.tanggal_lahir}
                  onChange={(newVal) =>
                    setFormData((prev) => ({ ...prev, tanggal_lahir: newVal }))
                  }
                  disabled={isSaving}
                  triggerClassName="h-10 rounded-xl text-sm"
                  placeholder="Pilih tanggal lahir"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  RT / RW <span className="text-red-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: 01/05"
                  maxLength={10}
                  value={formData.rt_rw}
                  onChange={(e) => setFormData({ ...formData, rt_rw: e.target.value })}
                  required
                />
                <span className="text-[11px] text-gray-400 italic">Format: RT/RW (01–99 / RW aktif)</span>
              </div>
            </div>

            {/* Nomor HP */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Nomor HP (Opsional)
              </label>
              <Input
                type="tel"
                maxLength={15}
                placeholder="Contoh: 081234567890"
                value={formData.no_hp}
                onChange={(e) => setFormData({ ...formData, no_hp: e.target.value })}
              />
            </div>

            {/* Foto Profil Upload */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Foto Profil (.jpg, .png, maks 1 MB)
              </label>
              {previewUrl ? (
                <div className="flex items-center gap-3 p-2.5 rounded-xl border border-gray-200 bg-gray-50">
                  <img
                    src={previewUrl}
                    alt="Preview"
                    className="h-14 w-14 rounded-full object-cover border border-gray-300"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-gray-800 truncate">
                      {selectedFile?.name || "Foto terpilih"}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {selectedFile ? `${(selectedFile.size / 1024).toFixed(1)} KB` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveFile}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    aria-label="Hapus foto"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-xl p-4 cursor-pointer hover:border-green-400 hover:bg-green-50/20 transition-all duration-200">
                  <div className="flex items-center gap-2 text-gray-500 text-xs font-medium">
                    <Upload className="h-4 w-4 text-green-600" />
                    <span>Pilih file foto profil</span>
                  </div>
                  <span className="text-[10px] text-gray-400 mt-1">Format .jpg atau .png, maksimal 1 MB</span>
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
      )}
    </Modal>
  );
}
