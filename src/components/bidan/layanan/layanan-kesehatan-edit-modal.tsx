"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { updateLayananKesehatanSchema } from "@/lib/validations/schema";
import { cn } from "@/lib/utils";
import type { layanan_kesehatan } from "@prisma/client";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";

interface LayananKesehatanEditModalProps {
  isOpen: boolean;
  item: layanan_kesehatan | null;
  initialValues?: { judul_layanan: string; deskripsi_layanan: string } | null;
  onClose: (currentDraftValues?: { judul_layanan: string; deskripsi_layanan: string }) => void;
  onSave: (id: number, data: { judul_layanan: string; deskripsi_layanan: string }) => Promise<boolean>;
  onDraftChange?: (id: number, data: { judul_layanan: string; deskripsi_layanan: string }) => void;
}

const MAX_JUDUL_LENGTH = 50;
const MAX_DESKRIPSI_LENGTH = 500;

/**
 * LayananKesehatanEditModal — §2.3 Mode Penyuntingan
 *
 * - Kolom Judul: plain text area tanpa format khusus (§2.3, §2.6 maks 50 karakter).
 * - Kolom Isi Deskripsi: plain text area tanpa format khusus (§2.3, §2.6 maks 500 karakter).
 * - Tombol Simpan & Kembali di pojok kanan bawah (§2.3, _Global/03.md §17.2).
 * - Validasi input kosong (§2.5) & batas karakter (§2.6) menggunakan Zod terpusat.
 * - Spinner loading tak henti pada tombol Simpan saat pemrosesan backend (§18.5).
 */
export function LayananKesehatanEditModal({
  isOpen,
  item,
  initialValues,
  onClose,
  onSave,
  onDraftChange,
}: LayananKesehatanEditModalProps) {
  const [judul, setJudul] = useState("");
  const [deskripsi, setDeskripsi] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    judul?: string;
    deskripsi?: string;
  }>({});

  // Sinkronisasi form saat modal dibuka dengan initialValues (draft atau original)
  useEffect(() => {
    if (isOpen && item) {
      const initialJudul = initialValues?.judul_layanan ?? item.judul_layanan ?? "";
      const initialDeskripsi = initialValues?.deskripsi_layanan ?? item.deskripsi_layanan ?? "";
      setJudul(initialJudul);
      setDeskripsi(initialDeskripsi);
      setErrorMessage(null);
      setFieldErrors({});
    }
  }, [isOpen, item, initialValues]);

  // Update draft persistence on change
  const handleJudulChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setJudul(val);
    setFieldErrors((prev) => ({ ...prev, judul: undefined }));
    if (item && onDraftChange) {
      onDraftChange(item.id, { judul_layanan: val, deskripsi_layanan: deskripsi });
    }
  };

  const handleDeskripsiChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setDeskripsi(val);
    setFieldErrors((prev) => ({ ...prev, deskripsi: undefined }));
    if (item && onDraftChange) {
      onDraftChange(item.id, { judul_layanan: judul, deskripsi_layanan: val });
    }
  };

  const handleKembali = () => {
    // Menutup antarmuka penyuntingan dan tetap mempertahankan draft (§2.7)
    onClose({ judul_layanan: judul, deskripsi_layanan: deskripsi });
  };

  const handleSimpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;

    setErrorMessage(null);
    setFieldErrors({});

    const trimmedJudul = judul.trim();
    const trimmedDeskripsi = deskripsi.trim();

    // §2.5 Validasi Input Kosong
    if (!trimmedJudul || !trimmedDeskripsi) {
      const err = "Judul/Isi penjelasan tidak boleh kosong.";
      setErrorMessage(err);
      setFieldErrors({
        judul: !trimmedJudul ? "Judul layanan tidak boleh kosong." : undefined,
        deskripsi: !trimmedDeskripsi ? "Deskripsi layanan tidak boleh kosong." : undefined,
      });
      return;
    }

    // §2.6 Validasi Zod frontend
    const result = updateLayananKesehatanSchema.safeParse({
      judul_layanan: trimmedJudul,
      deskripsi_layanan: trimmedDeskripsi,
    });

    if (!result.success) {
      const errors = result.error.flatten().fieldErrors;
      const first =
        errors.judul_layanan?.[0] ?? errors.deskripsi_layanan?.[0] ?? "Input tidak valid.";
      setErrorMessage(first);
      setFieldErrors({
        judul: errors.judul_layanan?.[0],
        deskripsi: errors.deskripsi_layanan?.[0],
      });
      return;
    }

    try {
      setIsSaving(true);
      const success = await onSave(item.id, {
        judul_layanan: trimmedJudul,
        deskripsi_layanan: trimmedDeskripsi,
      });

      if (!success) {
        // §2.4 point 4: Backend gagal -> pertahankan draft, feedback error
        setErrorMessage("Gagal menyimpan perubahan ke server. Silakan coba lagi.");
      }
    } catch (err) {
      // §2.4 point 4: Mempertahankan draft dan menampilkan feedback error
      const msg = getFriendlyErrorMessage(err, "Terjadi kesalahan saat menyimpan data.", "bidan/layanan/edit-modal");
      setErrorMessage(msg);
    } finally {
      setIsSaving(false);
    }
  };

  if (!item) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleKembali}
      title={`Edit ${item.judul_layanan}`}
      className="max-w-xl"
    >
      <form onSubmit={handleSimpan} className="space-y-4 py-1">
        {/* Error Alert Feedback */}
        {errorMessage && (
          <div
            id="error-feedback-alert"
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 animate-in fade-in duration-200"
          >
            <p className="font-semibold">{errorMessage}</p>
          </div>
        )}

        {/* Kolom Judul (§2.3 plain text area tanpa format khusus) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="field-judul-layanan"
              className="text-xs font-semibold text-gray-700"
            >
              Judul Layanan <span className="text-red-500">*</span>
            </label>
            <span
              id="counter-judul-layanan"
              className={cn(
                "text-[11px] font-medium",
                judul.length > MAX_JUDUL_LENGTH
                  ? "text-red-600 font-bold"
                  : "text-muted-foreground"
              )}
            >
              {judul.length} / {MAX_JUDUL_LENGTH}
            </span>
          </div>

          <textarea
            id="field-judul-layanan"
            rows={2}
            value={judul}
            onChange={handleJudulChange}
            placeholder="Masukkan judul layanan kesehatan..."
            className={cn(
              "w-full rounded-lg border bg-background p-2.5 text-sm transition-colors",
              "focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary",
              fieldErrors.judul || judul.length > MAX_JUDUL_LENGTH
                ? "border-red-500 focus:border-red-500 focus:ring-red-500"
                : "border-border"
            )}
          />
          {fieldErrors.judul && (
            <p className="text-[11px] text-red-600">{fieldErrors.judul}</p>
          )}
        </div>

        {/* Kolom Isi Deskripsi (§2.3 plain text area tanpa format khusus) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="field-deskripsi-layanan"
              className="text-xs font-semibold text-gray-700"
            >
              Isi Penjelasan / Deskripsi <span className="text-red-500">*</span>
            </label>
            <span
              id="counter-deskripsi-layanan"
              className={cn(
                "text-[11px] font-medium",
                deskripsi.length > MAX_DESKRIPSI_LENGTH
                  ? "text-red-600 font-bold"
                  : "text-muted-foreground"
              )}
            >
              {deskripsi.length} / {MAX_DESKRIPSI_LENGTH}
            </span>
          </div>

          <textarea
            id="field-deskripsi-layanan"
            rows={5}
            value={deskripsi}
            onChange={handleDeskripsiChange}
            placeholder="Masukkan isi penjelasan fokus layanan kesehatan..."
            className={cn(
              "w-full rounded-lg border bg-background p-2.5 text-sm transition-colors leading-relaxed",
              "focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary",
              fieldErrors.deskripsi || deskripsi.length > MAX_DESKRIPSI_LENGTH
                ? "border-red-500 focus:border-red-500 focus:ring-red-500"
                : "border-border"
            )}
          />
          {fieldErrors.deskripsi && (
            <p className="text-[11px] text-red-600">{fieldErrors.deskripsi}</p>
          )}
        </div>

        {/* Footer Actions: Tombol Kembali & Simpan (§2.3, _Global/03.md §17.2) */}
        <div className="flex justify-end gap-2.5 pt-4 border-t border-border/60">
          <Button
            id="btn-edit-kembali"
            type="button"
            variant="outline"
            onClick={handleKembali}
            disabled={isSaving}
          >
            Kembali
          </Button>

          <Button
            id="btn-edit-simpan"
            type="submit"
            variant="default"
            disabled={isSaving}
            isLoading={isSaving}
            loadingLabel="Menyimpan..."
          >
            Simpan
          </Button>
        </div>
      </form>
    </Modal>
  );
}
