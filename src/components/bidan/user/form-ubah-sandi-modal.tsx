"use client";

import React, { useState, useEffect } from "react";
import { Eye, EyeOff, CheckCircle2, AlertCircle, Check, KeyRound, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ubahSandiAction } from "@/server/actions";
import {
  evaluatePasswordComplexity,
  type AkunModulItem,
} from "@/lib/validations/account";

interface FormUbahSandiModalProps {
  isOpen: boolean;
  onClose: () => void;
  account: AkunModulItem | null;
  onSuccess: (updatedAccount: AkunModulItem) => void;
}

/**
 * Form Ubah Sandi Akun Modul — Dokumen Spesifik §4.3, §4.4, §4.5, §4.6 & _Global/03.md §16, §17.2, §18.1.
 *
 * - Menampilkan card/modal Ubah Sandi (§4.3)
 * - Berisi: Sandi Lama, Sandi Baru, Konfirmasi Sandi Baru, Nama Modul, Email (§4.3)
 * - Dilengkapi ikon mata untuk show/hide sandi (§4.3)
 * - Tombol: Simpan, Kembali di pojok kanan bawah (_Global/03.md §17.2)
 * - Validasi Sandi Lama salah -> tooltip/indikator "Sandi lama salah" (§4.4)
 * - Validasi Sandi Baru -> kriteria kompleksitas deterministik + indikator keberhasilan pada field (§4.5)
 * - Konfirmasi Sandi Baru sama persis + indikator keberhasilan pada field (§4.5)
 * - Penyimpanan sukses -> update akun_modul.updated_at & popup "Sandi berhasil diperbarui!" + tombol Tutup (§4.6)
 */
export function FormUbahSandiModal({
  isOpen,
  onClose,
  account,
  onSuccess,
}: FormUbahSandiModalProps) {
  const [sandiLama, setSandiLama] = useState("");
  const [sandiBaru, setSandiBaru] = useState("");
  const [konfirmasiSandiBaru, setKonfirmasiSandiBaru] = useState("");

  const [showSandiLama, setShowSandiLama] = useState(false);
  const [showSandiBaru, setShowSandiBaru] = useState(false);
  const [showKonfirmasiSandiBaru, setShowKonfirmasiSandiBaru] = useState(false);

  const [errorSandiLama, setErrorSandiLama] = useState<string | null>(null);
  const [showTooltipSandiLama, setShowTooltipSandiLama] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Pop-up state saat sandi berhasil diperbarui (§4.6)
  const [showSuccessPopup, setShowSuccessPopup] = useState(false);
  const [savedAccount, setSavedAccount] = useState<AkunModulItem | null>(null);

  // Reset form saat modal dibuka
  useEffect(() => {
    if (isOpen) {
      setSandiLama("");
      setSandiBaru("");
      setKonfirmasiSandiBaru("");
      setShowSandiLama(false);
      setShowSandiBaru(false);
      setShowKonfirmasiSandiBaru(false);
      setErrorSandiLama(null);
      setShowTooltipSandiLama(false);
      setGeneralError(null);
      setIsSubmitting(false);
      setShowSuccessPopup(false);
      setSavedAccount(null);
    }
  }, [isOpen, account]);

  // Evaluasi kompleksitas sandi baru secara real-time
  const complexity = evaluatePasswordComplexity(sandiBaru);
  const isSandiBaruValid = sandiBaru.length > 0 && complexity.isValid;

  // Evaluasi kecocokan konfirmasi sandi baru
  const isKonfirmasiValid =
    konfirmasiSandiBaru.length > 0 && konfirmasiSandiBaru === sandiBaru;
  const isKonfirmasiMismatch =
    konfirmasiSandiBaru.length > 0 && konfirmasiSandiBaru !== sandiBaru;

  // Tombol Simpan aktif hanya jika seluruh validasi terpenuhi
  const canSubmit =
    sandiLama.trim().length > 0 &&
    isSandiBaruValid &&
    isKonfirmasiValid &&
    !isSubmitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account || !canSubmit) return;

    setErrorSandiLama(null);
    setShowTooltipSandiLama(false);
    setGeneralError(null);
    setIsSubmitting(true);

    try {
      const res = await ubahSandiAction({
        akunId: account.id,
        sandiLama,
        sandiBaru,
        konfirmasiSandiBaru,
      });

      if (!res.success) {
        if (res.error === "Sandi lama salah" || res.fieldErrors?.sandiLama) {
          setErrorSandiLama("Sandi lama salah");
          setShowTooltipSandiLama(true);
        } else {
          setGeneralError(res.error || "Gagal memperbarui sandi.");
        }
        return;
      }

      if (res.data) {
        setSavedAccount(res.data);
        setShowSuccessPopup(true);
      }
    } catch {
      setGeneralError("Terjadi kesalahan koneksi saat memperbarui kata sandi.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCloseSuccessPopup = () => {
    setShowSuccessPopup(false);
    if (savedAccount) {
      onSuccess(savedAccount);
    }
    onClose();
  };

  if (!isOpen || !account) return null;

  return (
    <>
      <Modal
        isOpen={isOpen && !showSuccessPopup}
        onClose={onClose}
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        title={
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
              <KeyRound className="h-5 w-5 stroke-[1.5]" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900 leading-tight">
                Ubah Sandi Akun
              </h3>
              <p className="text-xs text-gray-500 font-normal">
                Modul: {account.nama_modul}
              </p>
            </div>
          </div>
        }
        className="max-w-lg"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
              className="text-xs h-9 px-4 rounded-xl text-gray-600 hover:bg-gray-100"
            >
              Kembali
            </Button>
            <Button
              type="submit"
              form="form-ubah-sandi"
              disabled={!canSubmit}
              className="text-xs h-9 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition-all disabled:opacity-50"
            >
              {isSubmitting ? (
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Menyimpan...
                </span>
              ) : (
                "Simpan"
              )}
            </Button>
          </div>
        }
      >
        <form id="form-ubah-sandi" onSubmit={handleSubmit} className="space-y-5">
          {/* ── INFORMASI KONTEKS AKUN (READ-ONLY / LOCKED) ── */}
          <div className="rounded-xl border border-gray-100 bg-gray-50/80 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-500 font-medium">Nama Modul:</span>
              <span className="font-semibold text-gray-800 bg-white px-2.5 py-0.5 rounded-md border border-gray-200">
                {account.nama_modul}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-500 font-medium">Email:</span>
              <span className="font-semibold text-gray-800 bg-white px-2.5 py-0.5 rounded-md border border-gray-200">
                {account.email_modul}
              </span>
            </div>
          </div>

          {/* Alert General Error */}
          {generalError && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs font-medium">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{generalError}</span>
            </div>
          )}

          {/* ── 1. SANDI LAMA ── */}
          <div className="space-y-1.5">
            <label
              htmlFor="sandi-lama-input"
              className="block text-xs font-semibold text-gray-700"
            >
              Sandi Lama <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Input
                id="sandi-lama-input"
                type={showSandiLama ? "text" : "password"}
                value={sandiLama}
                onChange={(e) => {
                  setSandiLama(e.target.value);
                  if (errorSandiLama) {
                    setErrorSandiLama(null);
                    setShowTooltipSandiLama(false);
                  }
                }}
                placeholder="Masukkan sandi saat ini"
                className={`pr-10 text-xs h-10 ${
                  errorSandiLama
                    ? "border-red-500 focus-visible:ring-red-400 bg-red-50/30"
                    : ""
                }`}
                required
              />
              <button
                type="button"
                aria-label={showSandiLama ? "Sembunyikan sandi lama" : "Tampilkan sandi lama"}
                onClick={() => setShowSandiLama(!showSandiLama)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
              >
                {showSandiLama ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>

              {/* Tooltip Sandi Lama Salah (§4.4) */}
              {errorSandiLama && (showTooltipSandiLama || true) && (
                <div
                  role="tooltip"
                  id="sandi-lama-tooltip"
                  className="absolute bottom-full left-0 z-50 mb-1.5 flex items-center gap-1.5 rounded-md bg-red-800 px-2.5 py-1 text-xs font-medium text-white shadow-lg animate-in fade-in zoom-in-95"
                >
                  <AlertCircle className="h-3.5 w-3.5 text-white shrink-0" />
                  <span>Sandi lama salah</span>
                  <span className="absolute left-4 top-full border-4 border-transparent border-t-red-800" />
                </div>
              )}
            </div>
            {errorSandiLama && (
              <p className="text-[11px] font-medium text-red-600 mt-1 flex items-center gap-1">
                <AlertCircle className="h-3 w-3" />
                Sandi lama salah. Silakan periksa kembali kata sandi saat ini.
              </p>
            )}
          </div>

          {/* ── 2. SANDI BARU ── */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="sandi-baru-input"
                className="block text-xs font-semibold text-gray-700"
              >
                Sandi Baru <span className="text-red-500">*</span>
              </label>
              {/* Indikator Keberhasilan pada Field Sandi Baru (§4.5) */}
              {isSandiBaruValid && (
                <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-600 animate-in fade-in duration-200">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Sandi memenuhi kriteria
                </span>
              )}
            </div>
            <div className="relative">
              <Input
                id="sandi-baru-input"
                type={showSandiBaru ? "text" : "password"}
                value={sandiBaru}
                onChange={(e) => setSandiBaru(e.target.value)}
                placeholder="Masukkan sandi baru"
                className={`pr-10 text-xs h-10 transition-colors ${
                  isSandiBaruValid
                    ? "border-emerald-500 focus-visible:ring-emerald-400 bg-emerald-50/20"
                    : ""
                }`}
                required
              />
              <button
                type="button"
                aria-label={showSandiBaru ? "Sembunyikan sandi baru" : "Tampilkan sandi baru"}
                onClick={() => setShowSandiBaru(!showSandiBaru)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
              >
                {showSandiBaru ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>

            {/* Checklist Kompleksitas Sandi Canonical (§4.5) */}
            <div className="mt-2 rounded-xl border border-gray-100 bg-gray-50/60 p-2.5">
              <p className="text-[11px] font-semibold text-gray-600 mb-1.5">
                Kriteria Kompleksitas Sandi:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {complexity.criteriaResults.map((criterion) => (
                  <div
                    key={criterion.id}
                    className={`flex items-center gap-1.5 text-[11px] transition-colors ${
                      criterion.met
                        ? "text-emerald-700 font-medium"
                        : "text-gray-400"
                    }`}
                  >
                    <div
                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                        criterion.met
                          ? "bg-emerald-500 border-emerald-600 text-white"
                          : "border-gray-300 bg-white"
                      }`}
                    >
                      {criterion.met ? (
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      ) : (
                        <span className="h-1 w-1 rounded-full bg-gray-300" />
                      )}
                    </div>
                    <span>{criterion.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ── 3. KONFIRMASI SANDI BARU ── */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="konfirmasi-sandi-input"
                className="block text-xs font-semibold text-gray-700"
              >
                Konfirmasi Sandi Baru <span className="text-red-500">*</span>
              </label>
              {/* Indikator Keberhasilan pada Field Konfirmasi Sandi Baru (§4.5) */}
              {isKonfirmasiValid && (
                <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-600 animate-in fade-in duration-200">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Konfirmasi sandi cocok
                </span>
              )}
            </div>
            <div className="relative">
              <Input
                id="konfirmasi-sandi-input"
                type={showKonfirmasiSandiBaru ? "text" : "password"}
                value={konfirmasiSandiBaru}
                onChange={(e) => setKonfirmasiSandiBaru(e.target.value)}
                placeholder="Ketik ulang sandi baru"
                className={`pr-10 text-xs h-10 transition-colors ${
                  isKonfirmasiValid
                    ? "border-emerald-500 focus-visible:ring-emerald-400 bg-emerald-50/20"
                    : isKonfirmasiMismatch
                    ? "border-red-400 focus-visible:ring-red-400 bg-red-50/20"
                    : ""
                }`}
                required
              />
              <button
                type="button"
                aria-label={
                  showKonfirmasiSandiBaru
                    ? "Sembunyikan konfirmasi sandi baru"
                    : "Tampilkan konfirmasi sandi baru"
                }
                onClick={() =>
                  setShowKonfirmasiSandiBaru(!showKonfirmasiSandiBaru)
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
              >
                {showKonfirmasiSandiBaru ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {isKonfirmasiMismatch && (
              <p className="text-[11px] text-red-500 mt-1 flex items-center gap-1 font-medium">
                <AlertCircle className="h-3 w-3" />
                Konfirmasi sandi baru harus sama persis dengan sandi baru.
              </p>
            )}
          </div>

        </form>
      </Modal>

      {/* ── POP-UP KEBERHASILAN PERUBAHAN SANDI (§4.6) ── */}
      <Modal
        isOpen={showSuccessPopup}
        onClose={handleCloseSuccessPopup}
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
              id="ubah-sandi-success-text"
              className="text-base font-bold text-gray-900"
            >
              Sandi berhasil diperbarui!
            </h4>
            <p className="text-xs text-gray-500 leading-relaxed max-w-xs">
              Kata sandi untuk modul <strong>{account.nama_modul}</strong> telah berhasil disimpan secara aman.
            </p>
          </div>

          <div className="pt-2 w-full">
            <Button
              type="button"
              onClick={handleCloseSuccessPopup}
              className="w-full text-xs h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-sm"
            >
              Tutup
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
