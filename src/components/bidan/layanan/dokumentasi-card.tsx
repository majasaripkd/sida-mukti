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
import { isSafeAvatarSrc } from "@/lib/security";

interface DokumentasiCardProps {
  item: dokumentasi_beranda;
  displayOrder: number;
  onSave: (slot_urutan: number, file: File) => Promise<boolean>;
  onDelete: (item: dokumentasi_beranda) => void;
  onWarningSize: (message?: string) => void;
  animationIndex?: number;
  isSaving?: boolean;
}

function formatUpdatedAt(date: Date | string | null): string {
  if (!date) return "Belum pernah diperbarui";
  try {
    const d = new Date(date);
    return d.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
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
 * DokumentasiCard — Card foto dokumentasi beranda dinamis.
 * - Label urutan tampil dinamis ("Foto 1", "Foto 2", dst.).
 * - Mendukung mode Update Foto in-place dan tombol Hapus dengan konfirmasi.
 */
export function DokumentasiCard({
  item,
  displayOrder,
  onSave,
  onDelete,
  onWarningSize,
  animationIndex = 0,
  isSaving = false,
}: DokumentasiCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);
  const [isLocalSaving, setIsLocalSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const hasRenderablePhoto =
    Boolean(item.foto_path) &&
    item.foto_path.trim() !== "" &&
    !item.foto_path.startsWith("/dokumentasi/placeholder") &&
    !imageError;

  const handleOpenEditMode = () => {
    setIsEditing(true);
    setSelectedFile(null);
    setPreviewUrl(null);
    setCardError(null);
  };

  const handleTriggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";

    if (!file) return;

    const validation = validateDokumentasiFile({
      name: file.name,
      size: file.size,
      type: file.type,
    });

    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const sizeError = fieldErrors.size?.[0];

      if (file.size > MAX_DOKUMENTASI_FILE_SIZE || sizeError) {
        onWarningSize(ERROR_DOKUMENTASI_SIZE);
      } else {
        onWarningSize("Hanya file format .jpg dan .png yang diizinkan.");
      }
      return;
    }

    setSelectedFile(file);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setCardError(null);
  };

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
        setIsEditing(false);
        setSelectedFile(null);
        setPreviewUrl(null);
        setImageError(false);
      } else {
        setCardError("Gagal menyimpan foto ke server. Silakan coba lagi.");
      }
    } catch (err) {
      const msg = getFriendlyErrorMessage(
        err,
        "Gagal menyimpan foto.",
        "bidan/layanan/dokumentasi-card",
      );
      setCardError(msg);
    } finally {
      setIsLocalSaving(false);
    }
  };

  const handleCancel = () => {
    setIsEditing(false);
    setSelectedFile(null);
    setPreviewUrl(null);
    setCardError(null);
  };

  const busy = isSaving || isLocalSaving;

  // ─── CARD VIEW PENYUNTINGAN ──────────────────────────────────────────────
  if (isEditing) {
    return (
      <div
        style={revealStyle(0)}
        className={cn(
          "op-reveal relative flex flex-col justify-between rounded-2xl border-2 border-emerald-500/70 bg-white p-5 shadow-lg",
          "transition-[border-color,box-shadow] duration-300 ease-in-out",
          "hover:border-emerald-500",
        )}
        data-testid={`dokumentasi-edit-card-${item.id}`}
      >
        <input
          ref={fileInputRef}
          id={`file-input-foto-${item.id}`}
          type="file"
          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
          className="hidden"
          onChange={handleFileChange}
        />

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 whitespace-nowrap">
              <ImageIcon className="h-3.5 w-3.5 text-emerald-600" />
              Edit Foto {displayOrder}
            </span>
          </div>

          <div className="relative h-48 w-full overflow-hidden rounded-xl border border-gray-200 bg-gray-50 shadow-inner">
            {previewUrl && isSafeAvatarSrc(previewUrl, { allowPreview: true }) ? (
              <div className="relative h-full w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt={`Preview Baru Foto ${displayOrder}`}
                  className="h-full w-full object-cover"
                />
                <div className="absolute top-2 left-2 rounded bg-emerald-600/90 px-2 py-0.5 text-[10px] font-medium text-white shadow">
                  Foto Baru Terpilih
                </div>
              </div>
            ) : hasRenderablePhoto && isSafeAvatarSrc(item.foto_path) ? (
              <div className="relative h-full w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.foto_path}
                  alt={`Foto Saat Ini ${displayOrder}`}
                  className="h-full w-full object-cover"
                  onError={() => setImageError(true)}
                />
                <div className="absolute top-2 left-2 rounded bg-gray-800/80 px-2 py-0.5 text-[10px] font-medium text-white shadow">
                  Foto Saat Ini
                </div>
              </div>
            ) : (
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

          <div>
            <Button
              id={`btn-choose-file-foto-${item.id}`}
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

        <div className="mt-5 flex items-center justify-end gap-2 border-t border-gray-100 pt-3">
          <Button
            id={`btn-kembali-foto-${item.id}`}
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

          <Button
            id={`btn-simpan-foto-${item.id}`}
            type="button"
            variant="default"
            size="sm"
            className="bg-emerald-600 text-white hover:bg-emerald-700 transition-all duration-300 ease-in-out shadow-xs"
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

  // ─── CARD VIEW NORMAL ────────────────────────────────────────────────────
  return (
    <div
      style={cardStaggerStyle(animationIndex, { baseDelayMs: 25, stepMs: 45, maxDelayMs: 180 })}
      className={cn(
        "op-reveal group relative flex flex-col justify-between rounded-2xl border border-gray-200 bg-white p-5 shadow-xs",
        "transition-[box-shadow,transform,border-color,background-color] duration-300 ease-in-out hover:border-emerald-400 hover:shadow-emerald-500/10 hover:shadow-md",
      )}
      data-testid={`dokumentasi-card-${item.id}`}
    >
      <div className="space-y-3.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 whitespace-nowrap group-hover:bg-emerald-50 group-hover:text-emerald-700 transition-colors duration-300">
            <ImageIcon className="h-3.5 w-3.5 text-gray-400 group-hover:text-emerald-600 transition-colors" />
            Foto {displayOrder}
          </span>
        </div>

        <div className="relative h-48 w-full overflow-hidden rounded-xl border border-gray-100 bg-slate-50 shadow-sm photo-landing">
          {hasRenderablePhoto && isSafeAvatarSrc(item.foto_path) ? (
            <div className="relative h-full w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.foto_path}
                alt={`Dokumentasi Foto ${displayOrder}`}
                className="h-full w-full object-cover transition-transform duration-500 ease-in-out group-hover:scale-[1.02]"
                onError={() => setImageError(true)}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            </div>
          ) : (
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
                Foto #{displayOrder}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
          <Clock className="h-3 w-3 text-gray-400 shrink-0" />
          <span>Terakhir disunting:</span>
          <span className="font-medium text-gray-700">
            {formatUpdatedAt(item.updated_at)}
          </span>
        </div>
      </div>

      {/* Tombol Aksi Update & Hapus di Pojok Kanan Bawah */}
      <div className="mt-4 flex items-center justify-end border-t border-gray-100 pt-3">
        <CardActions
          idPrefix={`dokumentasi-${item.id}`}
          actions={[
            {
              type: "edit",
              label: "Update Foto",
              icon: <Upload className="h-4 w-4" />,
              onClick: handleOpenEditMode,
              className:
                "hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 focus:ring-emerald-500",
            },
            {
              type: "hapus",
              label: "Hapus Foto",
              onClick: () => onDelete(item),
            },
          ]}
        />
      </div>
    </div>
  );
}
