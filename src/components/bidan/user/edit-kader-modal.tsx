"use client";

import React, { useState, useEffect, useRef } from "react";
import { Upload, X, AlertCircle, CheckCircle2, Loader2, Lock } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import { updateKaderAction, checkNikKaderUniquenessAction } from "@/server/actions";
import { cn } from "@/lib/utils";
import { TIMEZONE_CANONICAL } from "@/lib/usia";
import {
  KATEGORI_KADER_VALUES,
  MAX_FOTO_KADER_SIZE,
  ALLOWED_FOTO_KADER_EXTENSIONS,
  ERROR_FOTO_KADER_SIZE,
  ERROR_FOTO_KADER_FORMAT,
  type KategoriKader,
} from "@/lib/validations/kader";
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

interface EditKaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  kader: KaderWithDerived | null;
  onSuccess: (updatedKader: KaderWithDerived) => void;
}

export function EditKaderModal({
  isOpen,
  onClose,
  kader,
  onSuccess,
}: EditKaderModalProps) {
  const [formData, setFormData] = useState({
    nik: "",
    nama_kader: "",
    jabatan: "",
    kategori_kader: "Kader K2" as KategoriKader,
    tanggal_lahir: "",
    rt_rw: "",
    no_hp: "",
    status_keaktifan_kader: "Aktif",
    foto_profil: "" as string | null,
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

  useEffect(() => {
    if (kader && isOpen && !showSuccessModal) {
      const birthDateStr = kader.tanggal_lahir
        ? new Date(kader.tanggal_lahir).toISOString().split("T")[0]
        : "";

      setFormData({
        nik: kader.nik || "",
        nama_kader: kader.nama_kader,
        jabatan: kader.jabatan || "",
        kategori_kader: kader.kategori_kader === "Kader K3" ? "Kader K3" : "Kader K2",
        tanggal_lahir: birthDateStr || "",
        rt_rw: kader.rt_rw,
        no_hp: kader.no_hp || "",
        status_keaktifan_kader: kader.status_keaktifan_kader,
        foto_profil: kader.foto_profil,
      });

      setSelectedFile(null);
      setPreviewUrl(kader.foto_profil || null);
      setErrorMessage(null);
      setNikError(null);
      setNikValid(true);
      setNikChecking(false);
    }
  }, [kader, isOpen, showSuccessModal]);

  // Reset state sukses saat modal ditutup dari luar
  useEffect(() => {
    if (!isOpen) {
      setShowSuccessModal(false);
      setSavedKader(null);
    }
  }, [isOpen]);

  // Clean up object URL
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Debounced NIK uniqueness check (kecualikan kader.id sendiri)
  useEffect(() => {
    if (!isOpen || !kader) return;

    const trimmed = formData.nik.trim();
    if (!trimmed) {
      setNikError(null);
      setNikValid(true);
      setNikChecking(false);
      return;
    }

    // Jika NIK tidak berubah dari nilai awal milik kader sendiri, tetap valid
    if (trimmed === kader.nik) {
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
        const res = await checkNikKaderUniquenessAction(trimmed, kader.id);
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
  }, [formData.nik, isOpen, kader]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_FOTO_KADER_SIZE) {
      setErrorMessage(ERROR_FOTO_KADER_SIZE);
      return;
    }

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

  const handleRemovePhoto = () => {
    setSelectedFile(null);
    if (previewUrl && previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setFormData((prev) => ({ ...prev, foto_profil: null }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kader) return;

    setErrorMessage(null);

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
      dataPayload.append("tanggal_lahir", formData.tanggal_lahir);
      dataPayload.append("rt_rw", formData.rt_rw.trim());
      dataPayload.append("no_hp", formData.no_hp.trim() || "");
      dataPayload.append("status_keaktifan_kader", formData.status_keaktifan_kader);

      if (selectedFile) {
        dataPayload.append("foto_file", selectedFile);
      } else if (formData.foto_profil === null) {
        dataPayload.append("foto_profil", "");
      }

      const res = await updateKaderAction(kader.id, dataPayload);
      if (res.success && res.data) {
        setSavedKader(res.data);
        setShowSuccessModal(true);
      } else {
        setErrorMessage(res.error || "Gagal memperbarui data kader.");
      }
    } catch (err) {
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan pada server.",
          "bidan/user/edit-kader",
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

  if (!kader) return null;

  const isSubmitDisabled =
    isSaving ||
    !formData.nama_kader.trim() ||
    !formData.jabatan.trim() ||
    !formData.kategori_kader ||
    !formData.rt_rw.trim() ||
    (Boolean(formData.nik.trim()) && !nikValid) ||
    nikChecking;

  return (
    <>
      <Modal
        isOpen={isOpen && !showSuccessModal}
        onClose={onClose}
        title={`Edit - ${kader.nama_kader}`}
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        size="max-w-lg"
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
              form="edit-kader-form"
              variant="default"
              disabled={isSubmitDisabled}
              isLoading={isSaving}
              loadingLabel="Menyimpan..."
            >
              Simpan
            </Button>
          </div>
        }
      >
        <form id="edit-kader-form" onSubmit={handleSubmit} className="flex flex-col space-y-4 px-1.5 py-1">
          {errorMessage && (
            <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs font-medium text-red-600 border border-red-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="space-y-3.5">
            {/* Usia (Locked/Read-Only field per §17.2) — ID Kader disembunyikan dari tampilan */}
            <div className="p-3 rounded-xl bg-gray-50 border border-gray-200/80">
              <div>
                <span className="flex items-center gap-1 text-[11px] font-semibold text-gray-500 mb-0.5">
                  <Lock className="h-3 w-3 text-gray-400" />
                  Usia Saat Ini (Dihitung)
                </span>
                <p className="text-xs font-bold text-gray-800">
                  {kader.usia !== null && kader.usia !== undefined ? `${kader.usia} tahun` : "-"}
                </p>
              </div>
            </div>

            {/* NIK Field (Editable) */}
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
                <label htmlFor="edit-kader-tanggal-lahir" className="block text-xs font-semibold text-gray-700 mb-1">
                  Tanggal Lahir (Opsional)
                </label>
                <DatepickerDMY
                  id="edit-kader-tanggal-lahir"
                  name="tanggal_lahir"
                  max={todayJakartaStr()}
                  value={formData.tanggal_lahir}
                  onChange={(newVal) =>
                    setFormData((prev) => ({ ...prev, tanggal_lahir: newVal }))
                  }
                  disabled={isSaving}
                  triggerClassName="h-10 rounded-xl text-sm"
                  placeholder="Pilih tanggal lahir (HH/BB/TTTT)"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  RT / RW <span className="text-red-500">*</span>
                </label>
                <Input
                  type="text"
                  maxLength={10}
                  placeholder="Contoh: 01/05"
                  value={formData.rt_rw}
                  onChange={(e) => setFormData({ ...formData, rt_rw: e.target.value })}
                  required
                />
              </div>
            </div>

            {/* Nomor HP */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Nomor HP
              </label>
              <Input
                type="tel"
                maxLength={15}
                value={formData.no_hp}
                onChange={(e) => setFormData({ ...formData, no_hp: e.target.value })}
              />
            </div>

            {/* Status Keaktifan Kader */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Status Keaktifan Kader <span className="text-red-500">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, status_keaktifan_kader: "Aktif" })}
                  className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl border text-xs font-semibold transition-all ${formData.status_keaktifan_kader === "Aktif"
                    ? "bg-emerald-50 border-emerald-300 text-emerald-700 ring-2 ring-emerald-200"
                    : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
                    }`}
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Aktif
                </button>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, status_keaktifan_kader: "Nonaktif" })}
                  className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl border text-xs font-semibold transition-all ${formData.status_keaktifan_kader === "Nonaktif"
                    ? "bg-gray-100 border-gray-300 text-gray-800 ring-2 ring-gray-300"
                    : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
                    }`}
                >
                  <span className="h-2 w-2 rounded-full bg-gray-400" />
                  Nonaktif
                </button>
              </div>
            </div>

            {/* Foto Profil Upload / Preview */}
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
                    aria-label="Hapus foto"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-xl p-4 cursor-pointer hover:border-green-400 hover:bg-green-50/20 transition-all duration-200">
                  <div className="flex items-center gap-2 text-gray-500 text-xs font-medium">
                    <Upload className="h-4 w-4 text-green-600" />
                    <span>Unggah foto profil baru</span>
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
      </Modal>

      {/* ── Pop-Up Sukses Edit Data Kader ── */}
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
              id="edit-kader-success-title"
              className="text-base font-bold text-gray-900"
            >
              Data kader berhasil diperbarui
            </h4>
            <p className="text-xs text-gray-500 leading-relaxed max-w-xs">
              Perubahan data kader berhasil disimpan ke dalam sistem.
            </p>
          </div>

          <div className="pt-2 w-full">
            <Button
              id="edit-kader-success-btn"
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
