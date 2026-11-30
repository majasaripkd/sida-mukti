"use client";

import React, { useState, useRef, useEffect } from "react";
import Image from "next/image";
import {
  Upload,
  RotateCcw,
  Check,
  Loader2,
  AlertCircle,
  Clock,
  Image as ImageIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { CardActions } from "@/components/ui/card-actions";
import { cardStaggerStyle, revealStyle } from "@/components/ui/stagger";
import {
  validateDokumentasiFile,
  MAX_DOKUMENTASI_FILE_SIZE,
  ERROR_DOKUMENTASI_SIZE,
} from "@/lib/validations/schema";
import type { dokumentasi_beranda } from "@prisma/client";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";

interface DokumentasiCardProps {
  item: dokumentasi_beranda;
  onSave: (slot_urutan: number, file: File) => Promise<boolean>;
  onWarningSize: (message?: string) => void;
  animationIndex?: number;
  isSaving?: boolean;
}

/**
 * Format timestamp ke bahasa Indonesia (WIB)
 */
function formatUpdatedAt(date: Date | string | null): string {
  if (!date) return "Belum pernah diperbarui";
  try {
    const d = new Date(date);
    return d.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "Belum pernah diperbarui";
  }
}

/**
 * DokumentasiCard — §4.2–§4.7, _Global/03.md §13.2, §16.1, §18.2, §18.5, §18.7
 *
 * Mewakili satu slot foto pada carousel Beranda:
 * - Mode Normal: Tampilan foto slot, badge urutan, info update, tombol aksi Update di sudut kanan bawah.
 * - Mode Penyuntingan (Card Penyuntingan): Transisi in-place, preview foto saat ini/baru, tombol Update (buka file manager),
 *   serta tombol Simpan dan Kembali di pojok kanan bawah.
 */
export function DokumentasiCard({
  item,
  onSave,
  onWarningSize,
  animationIndex = 0,
  isSaving = false,
}: DokumentasiCardProps) {
  // View mode: normal vs edit card (§4.3)
  const [isEditing, setIsEditing] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);
  const [isLocalSaving, setIsLocalSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Bersihkan ObjectURL saat unmount atau saat previewUrl berubah
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Handler klik Update pada normal card (§4.3)
  const handleOpenEditMode = () => {
    setIsEditing(true);
    setSelectedFile(null);
    setPreviewUrl(null);
    setCardError(null);
  };

  // Handler klik Update pada card penyuntingan -> buka file manager lokal (§4.4)
  const handleTriggerFileInput = () => {
    fileInputRef.current?.click();
  };

  // Handler pemilihan file foto baru (§4.4, §4.5, §4.6)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset file input agar jika memilih file yang sama event tetap terpanggil
    e.target.value = "";

    if (!file) return;

    // Validasi Zod Frontend (§4.6)
    const validation = validateDokumentasiFile({
      name: file.name,
      size: file.size,
      type: file.type,
    });

    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const sizeError = fieldErrors.size?.[0];

      if (file.size > MAX_DOKUMENTASI_FILE_SIZE || sizeError) {
        // Ketika foto melebihi 1 MB -> upload ditolak, tampilkan pop-up "Batas max file 1 MB" (§4.6)
        onWarningSize(ERROR_DOKUMENTASI_SIZE);
      } else {
        // Format tidak didukung
        onWarningSize("Hanya file format .jpg dan .png yang diizinkan.");
      }
      return;
    }

    // File valid -> simpan file dan buat object URL untuk preview baru (§4.3)
    setSelectedFile(file);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setCardError(null);
  };

  // Handler Simpan (§4.7.1)
  const handleSave = async () => {
    if (!selectedFile) {
      setCardError("Silakan pilih berkas foto baru terlebih dahulu.");
      return;
    }

    try {
      setIsLocalSaving(true);
      setCardError(null);

      const success = await onSave(item.slot_urutan, selectedFile);

      if (success) {
        // Berhasil disimpan -> tutup mode edit
        setIsEditing(false);
        setSelectedFile(null);
        setPreviewUrl(null);
        setImageError(false);
      } else {
        // Gagal disimpan -> pertahankan draft/input, beri feedback error (§4.7.1)
        setCardError("Gagal menyimpan foto ke server. Silakan coba lagi.");
      }
    } catch (err) {
      const msg = getFriendlyErrorMessage(err, "Gagal menyimpan foto.", "bidan/layanan/dokumentasi-card");
      setCardError(msg);
    } finally {
      setIsLocalSaving(false);
    }
  };

  // Handler Kembali (§4.7.2)
  const handleCancel = () => {
    // Proses penyuntingan dibatalkan, perubahan tidak diterapkan, card penyuntingan ditutup
    setIsEditing(false);
    setSelectedFile(null);
    setPreviewUrl(null);
    setCardError(null);
  };

  const busy = isSaving || isLocalSaving;

  // ─── CARD VIEW PENYUNTINGAN (§4.3, §4.7) ───────────────────────────────────
  if (isEditing) {
    return (
      <div
        style={revealStyle(0)}
        className={cn(
          "op-reveal relative flex flex-col justify-between rounded-2xl border-2 border-emerald-500/70 bg-white p-5 shadow-lg",
          "transition-[border-color,box-shadow] duration-300 ease-in-out",
          "hover:border-emerald-500",
        )}
        data-testid={`dokumentasi-edit-card-slot-${item.slot_urutan}`}
      >
        {/* Hidden File Input (§4.4) */}
        <input
          ref={fileInputRef}
          id={`file-input-slot-${item.slot_urutan}`}
          type="file"
          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
          className="hidden"
          onChange={handleFileChange}
        />

        <div className="space-y-4">

          {/* Area Preview Foto (§4.3) */}
          <div className="relative h-48 w-full overflow-hidden rounded-xl border border-gray-200 bg-gray-50 shadow-inner group">
            {previewUrl ? (
              // Preview Foto Baru yang Baru Dipilih
              <div className="relative h-full w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt={`Preview Baru Slot ${item.slot_urutan}`}
                  className="h-full w-full object-cover"
                />
                <div className="absolute top-2 left-2 rounded bg-emerald-600/90 px-2 py-0.5 text-[10px] font-medium text-white shadow">
                  Foto Baru Terpilih
                </div>
              </div>
            ) : item.foto_path && !imageError ? (
              // Preview Foto Saat Ini (§4.3)
              <div className="relative h-full w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.foto_path}
                  alt={`Foto Saat Ini Slot ${item.slot_urutan}`}
                  className="h-full w-full object-cover"
                  onError={() => setImageError(true)}
                />
                <div className="absolute top-2 left-2 rounded bg-gray-800/80 px-2 py-0.5 text-[10px] font-medium text-white shadow">
                  Foto Saat Ini
                </div>
              </div>
            ) : (
              // Fallback Placeholder Jika Belum Ada Foto / Error
              <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center text-gray-400">
                <div className="relative mb-2 h-12 w-12 opacity-60">
                  <Image
                    src="/images/logo_posyandu.png"
                    alt="Logo Posyandu"
                    fill
                    className="object-contain"
                    sizes="48px"
                  />
                </div>
                <p className="text-xs font-medium text-gray-500">
                  Belum ada foto tersimpan
                </p>
              </div>
            )}
          </div>

          {/* Tombol Update untuk Membuka File Manager (§4.3, §4.4) */}
          <div>
            <Button
              id={`btn-choose-file-slot-${item.slot_urutan}`}
              type="button"
              variant="outline"
              size="sm"
              className={cn(
                "w-full border-dashed border-gray-300 hover:border-emerald-500 hover:bg-emerald-50/50 hover:text-emerald-700",
                "transition-all duration-300 ease-in-out",
                selectedFile && "border-emerald-400 bg-emerald-50/30 text-emerald-800 font-medium",
              )}
              onClick={handleTriggerFileInput}
              disabled={busy}
            >
              <Upload className="mr-1.5 h-4 w-4 stroke-[2]" />
              {selectedFile ? "Ganti Berkas Terpilih" : "Update (Pilih Foto Baru)"}
            </Button>
            <p className="mt-1.5 text-[11px] text-muted-foreground text-center">
              Format: <strong>.jpg</strong> atau <strong>.png</strong> • Ukuran maks: <strong>1 MB</strong>
            </p>
          </div>

          {/* Feedback Pesan Error (jika ada) */}
          {cardError && (
            <div
              className="flex items-start gap-1.5 rounded-md bg-red-50 p-2 text-xs text-red-700 animate-in fade-in duration-200"
              role="alert"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-500 mt-0.5" />
              <span>{cardError}</span>
            </div>
          )}
        </div>

        {/* Pojok Kanan Bawah Card Penyuntingan: Tombol Simpan & Kembali (§4.7) */}
        <div className="mt-5 flex items-center justify-end gap-2 border-t border-gray-100 pt-3">
          {/* Tombol Kembali (§4.7.2) */}
          <Button
            id={`btn-kembali-slot-${item.slot_urutan}`}
            type="button"
            variant="ghost"
            size="sm"
            className="text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition-all duration-300 ease-in-out"
            onClick={handleCancel}
            disabled={busy}
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Kembali
          </Button>

          {/* Tombol Simpan (§4.7.1, _Global/03.md §18.5 Loading Spinner) */}
          <Button
            id={`btn-simpan-slot-${item.slot_urutan}`}
            type="button"
            variant="default"
            size="sm"
            className={cn(
              "bg-emerald-600 text-white hover:bg-emerald-700",
              "transition-all duration-300 ease-in-out shadow-xs",
            )}
            onClick={handleSave}
            disabled={busy || !selectedFile}
          >
            {busy ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin duration-500" />
                Menyimpan...
              </>
            ) : (
              <>
                <Check className="mr-1.5 h-3.5 w-3.5 stroke-[2.5]" />
                Simpan
              </>
            )}
          </Button>
        </div>
      </div>
    );
  }

  // ─── CARD VIEW NORMAL (§4.2) ───────────────────────────────────────────────
  return (
    <div
      style={cardStaggerStyle(animationIndex, { baseDelayMs: 25, stepMs: 55, maxDelayMs: 165 })}
      className={cn(
        "op-reveal group relative flex flex-col justify-between rounded-2xl border border-gray-200 bg-white p-5 shadow-xs",
        // Magic bento hijau daun segar pada hover (_Global/03.md §18.7)
        "transition-[box-shadow,transform,border-color,background-color] duration-300 ease-in-out hover:border-emerald-400 hover:shadow-emerald-500/10 hover:shadow-md",
      )}
      data-testid={`dokumentasi-card-slot-${item.slot_urutan}`}
    >
      <div className="space-y-3.5">
        {/* Header Slot */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 group-hover:bg-emerald-50 group-hover:text-emerald-700 transition-colors duration-300">
              <ImageIcon className="h-3.5 w-3.5 text-gray-400 group-hover:text-emerald-600 transition-colors" />
              Slot {item.slot_urutan}
            </span>
          </div>
        </div>

        {/* Preview Foto Saat Ini dengan Rounded & Shadow (§18.2) */}
        <div className="relative h-48 w-full overflow-hidden rounded-xl border border-gray-100 bg-slate-50 shadow-sm photo-landing">
          {item.foto_path && !imageError ? (
            <div className="relative h-full w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.foto_path}
                alt={`Dokumentasi Slot ${item.slot_urutan}`}
                className="h-full w-full object-cover transition-transform duration-500 ease-in-out group-hover:scale-[1.02]"
                onError={() => setImageError(true)}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            </div>
          ) : (
            // Placeholder abu-abu dengan logo Posyandu di tengah (§3.13)
            <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center text-gray-400">
              <div className="relative mb-2 h-14 w-14 opacity-70">
                <Image
                  src="/images/logo_posyandu.png"
                  alt="Logo Posyandu"
                  fill
                  className="object-contain"
                  sizes="56px"
                />
              </div>
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-600">
                Dokumentasi Posyandu
              </span>
              <span className="text-[11px] text-gray-400 mt-0.5">
                Slot Foto #{item.slot_urutan}
              </span>
            </div>
          )}
        </div>

        {/* Informasi Waktu Terakhir Diperbarui */}
        <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
          <Clock className="h-3 w-3 text-gray-400 shrink-0" />
          <span>Terakhir disunting:</span>
          <span className="font-medium text-gray-700">
            {formatUpdatedAt(item.updated_at)}
          </span>
        </div>
      </div>

      {/* Sudut Kanan Bawah Card: Tombol Aksi Update (§4.2, _Global/03.md §16.1) */}
      <div className="mt-4 flex items-center justify-end border-t border-gray-100 pt-3">
        <CardActions
          actions={[
            {
              type: "edit",
              label: "Update Foto",
              icon: <Upload className="h-4 w-4" />,
              onClick: handleOpenEditMode,
              className: "hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 focus:ring-emerald-500",
            },
          ]}
        />
      </div>
    </div>
  );
}
