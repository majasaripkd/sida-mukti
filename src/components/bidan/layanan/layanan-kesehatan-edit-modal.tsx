"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import {
  createLayananKesehatanSchema,
  updateLayananKesehatanSchema,
  LAYANAN_ICON_OPTIONS,
  DEFAULT_LAYANAN_ICON_KEY,
  MAX_LABEL_FOKUS_LENGTH,
  type LayananIconKey,
} from "@/lib/validations/schema";
import {
  getDefaultIconKeyForKategori,
  getServiceIconByKey,
} from "@/components/landing/service-cards";
import { cn } from "@/lib/utils";
import type { layanan_kesehatan } from "@prisma/client";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";

export interface LayananFormValues {
  judul_layanan: string;
  deskripsi_layanan: string;
  label_fokus: string | null;
  ikon_key: LayananIconKey;
}

interface LayananKesehatanEditModalProps {
  isOpen: boolean;
  mode?: "create" | "edit";
  item: layanan_kesehatan | null;
  initialValues?: {
    judul_layanan: string;
    deskripsi_layanan: string;
    label_fokus?: string | null;
    ikon_key?: string | null;
  } | null;
  onClose: (currentDraftValues?: LayananFormValues) => void;
  onSave: (id: number | null, data: LayananFormValues) => Promise<boolean>;
  onDraftChange?: (id: number, data: LayananFormValues) => void;
}

const MAX_JUDUL_LENGTH = 50;
const MAX_DESKRIPSI_LENGTH = 500;

function resolveInitialIconKey(
  ikonKey?: string | null,
  item?: layanan_kesehatan | null,
): LayananIconKey {
  const candidate = ikonKey ?? item?.ikon_key ?? null;
  if (candidate && LAYANAN_ICON_OPTIONS.some((opt) => opt.key === candidate)) {
    return candidate as LayananIconKey;
  }
  if (item?.kategori_layanan) {
    return getDefaultIconKeyForKategori(item.kategori_layanan);
  }
  return DEFAULT_LAYANAN_ICON_KEY;
}

/**
 * LayananKesehatanEditModal — Mendukung mode Tambah dan Edit layanan kesehatan.
 * - Judul Layanan (maks 50 karakter)
 * - Isi Penjelasan / Deskripsi (maks 500 karakter)
 * - Label Singkat / Badge opsional (maks 40 karakter)
 * - Pilihan Ikon dari allowlist ikon outline
 */
export function LayananKesehatanEditModal({
  isOpen,
  mode = "edit",
  item,
  initialValues,
  onClose,
  onSave,
  onDraftChange,
}: LayananKesehatanEditModalProps) {
  const isCreateMode = mode === "create" || !item;

  const [judul, setJudul] = useState("");
  const [deskripsi, setDeskripsi] = useState("");
  const [labelFokus, setLabelFokus] = useState("");
  const [ikonKey, setIkonKey] = useState<LayananIconKey>(DEFAULT_LAYANAN_ICON_KEY);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    judul?: string;
    deskripsi?: string;
    labelFokus?: string;
    ikonKey?: string;
  }>({});

  useEffect(() => {
    if (!isOpen) return;

    if (isCreateMode) {
      setJudul("");
      setDeskripsi("");
      setLabelFokus("");
      setIkonKey(DEFAULT_LAYANAN_ICON_KEY);
    } else if (item) {
      setJudul(initialValues?.judul_layanan ?? item.judul_layanan ?? "");
      setDeskripsi(initialValues?.deskripsi_layanan ?? item.deskripsi_layanan ?? "");
      setLabelFokus(
        initialValues?.label_fokus !== undefined
          ? (initialValues.label_fokus ?? "")
          : (item.label_fokus ?? ""),
      );
      setIkonKey(resolveInitialIconKey(initialValues?.ikon_key, item));
    }

    setErrorMessage(null);
    setFieldErrors({});
  }, [isOpen, isCreateMode, item, initialValues]);

  const buildCurrentValues = (overrides?: Partial<LayananFormValues>): LayananFormValues => ({
    judul_layanan: overrides?.judul_layanan ?? judul,
    deskripsi_layanan: overrides?.deskripsi_layanan ?? deskripsi,
    label_fokus:
      overrides?.label_fokus !== undefined
        ? overrides.label_fokus
        : labelFokus.trim() === ""
          ? null
          : labelFokus,
    ikon_key: overrides?.ikon_key ?? ikonKey,
  });

  const emitDraftChange = (overrides?: Partial<LayananFormValues>) => {
    if (!isCreateMode && item && onDraftChange) {
      onDraftChange(item.id, buildCurrentValues(overrides));
    }
  };

  const handleJudulChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setJudul(val);
    setFieldErrors((prev) => ({ ...prev, judul: undefined }));
    emitDraftChange({ judul_layanan: val });
  };

  const handleDeskripsiChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setDeskripsi(val);
    setFieldErrors((prev) => ({ ...prev, deskripsi: undefined }));
    emitDraftChange({ deskripsi_layanan: val });
  };

  const handleLabelFokusChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setLabelFokus(val);
    setFieldErrors((prev) => ({ ...prev, labelFokus: undefined }));
    emitDraftChange({ label_fokus: val.trim() === "" ? null : val });
  };

  const handleSelectIcon = (key: LayananIconKey) => {
    setIkonKey(key);
    setFieldErrors((prev) => ({ ...prev, ikonKey: undefined }));
    emitDraftChange({ ikon_key: key });
  };

  const handleKembali = () => {
    if (isCreateMode) {
      onClose();
      return;
    }
    onClose(buildCurrentValues());
  };

  const handleSimpan = async (e: React.FormEvent) => {
    e.preventDefault();

    setErrorMessage(null);
    setFieldErrors({});

    const trimmedJudul = judul.trim();
    const trimmedDeskripsi = deskripsi.trim();
    const trimmedLabel = labelFokus.trim();

    if (!trimmedJudul || !trimmedDeskripsi) {
      setErrorMessage("Judul/Isi penjelasan tidak boleh kosong.");
      setFieldErrors({
        judul: !trimmedJudul ? "Judul layanan tidak boleh kosong." : undefined,
        deskripsi: !trimmedDeskripsi ? "Deskripsi layanan tidak boleh kosong." : undefined,
      });
      return;
    }

    const schema = isCreateMode ? createLayananKesehatanSchema : updateLayananKesehatanSchema;
    const result = schema.safeParse({
      judul_layanan: trimmedJudul,
      deskripsi_layanan: trimmedDeskripsi,
      label_fokus: trimmedLabel === "" ? null : trimmedLabel,
      ikon_key: ikonKey,
    });

    if (!result.success) {
      const errors = result.error.flatten().fieldErrors;
      const first =
        errors.judul_layanan?.[0] ??
        errors.deskripsi_layanan?.[0] ??
        errors.label_fokus?.[0] ??
        errors.ikon_key?.[0] ??
        "Input tidak valid.";
      setErrorMessage(first);
      setFieldErrors({
        judul: errors.judul_layanan?.[0],
        deskripsi: errors.deskripsi_layanan?.[0],
        labelFokus: errors.label_fokus?.[0],
        ikonKey: errors.ikon_key?.[0],
      });
      return;
    }

    try {
      setIsSaving(true);
      const success = await onSave(isCreateMode ? null : item.id, {
        judul_layanan: result.data.judul_layanan,
        deskripsi_layanan: result.data.deskripsi_layanan,
        label_fokus: result.data.label_fokus ?? null,
        ikon_key: (result.data.ikon_key ?? DEFAULT_LAYANAN_ICON_KEY) as LayananIconKey,
      });

      if (!success) {
        setErrorMessage("Gagal menyimpan perubahan ke server. Silakan coba lagi.");
      }
    } catch (err) {
      const msg = getFriendlyErrorMessage(
        err,
        "Terjadi kesalahan saat menyimpan data.",
        "bidan/layanan/edit-modal",
      );
      setErrorMessage(msg);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleKembali}
      title={isCreateMode ? "Tambah Layanan Kesehatan" : `Edit ${item?.judul_layanan ?? "Layanan"}`}
      className="max-w-xl"
    >
      <form onSubmit={handleSimpan} className="space-y-4 py-1">
        {errorMessage && (
          <div
            id="error-feedback-alert"
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 animate-in fade-in duration-200"
          >
            <p className="font-semibold">{errorMessage}</p>
          </div>
        )}

        {/* Kolom Judul */}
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
                  : "text-muted-foreground",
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
                : "border-border",
            )}
          />
          {fieldErrors.judul && (
            <p className="text-[11px] text-red-600">{fieldErrors.judul}</p>
          )}
        </div>

        {/* Kolom Label Singkat Opsional */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="field-label-fokus-layanan"
              className="text-xs font-semibold text-gray-700"
            >
              Label Singkat <span className="text-muted-foreground font-normal">(Opsional)</span>
            </label>
            <span
              id="counter-label-fokus-layanan"
              className={cn(
                "text-[11px] font-medium",
                labelFokus.length > MAX_LABEL_FOKUS_LENGTH
                  ? "text-red-600 font-bold"
                  : "text-muted-foreground",
              )}
            >
              {labelFokus.length} / {MAX_LABEL_FOKUS_LENGTH}
            </span>
          </div>

          <input
            id="field-label-fokus-layanan"
            type="text"
            value={labelFokus}
            onChange={handleLabelFokusChange}
            placeholder="Contoh: Ibu & Anak, Gizi Balita, Konseling"
            className={cn(
              "w-full rounded-lg border bg-background px-2.5 py-2 text-sm transition-colors",
              "focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary",
              fieldErrors.labelFokus || labelFokus.length > MAX_LABEL_FOKUS_LENGTH
                ? "border-red-500 focus:border-red-500 focus:ring-red-500"
                : "border-border",
            )}
          />
          {fieldErrors.labelFokus && (
            <p className="text-[11px] text-red-600">{fieldErrors.labelFokus}</p>
          )}
        </div>

        {/* Pilihan Ikon Outline */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-gray-700">
            Ikon Layanan
          </span>
          <div className="grid grid-cols-4 gap-2">
            {LAYANAN_ICON_OPTIONS.map((option) => {
              const isSelected = ikonKey === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  id={`btn-ikon-layanan-${option.key}`}
                  onClick={() => handleSelectIcon(option.key)}
                  aria-pressed={isSelected}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 rounded-xl border p-2 text-center transition-all duration-200 ease-in-out",
                    "focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1",
                    isSelected
                      ? "border-primary bg-primary/10 text-primary shadow-xs"
                      : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-primary",
                  )}
                >
                  {getServiceIconByKey(
                    option.key,
                    cn(
                      "h-5 w-5 transition-colors",
                      isSelected ? "text-primary" : "text-emerald-600/80",
                    ),
                  )}
                  <span className="text-[10px] font-medium leading-tight line-clamp-1">
                    {option.label}
                  </span>
                </button>
              );
            })}
          </div>
          {fieldErrors.ikonKey && (
            <p className="text-[11px] text-red-600">{fieldErrors.ikonKey}</p>
          )}
        </div>

        {/* Kolom Isi Deskripsi */}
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
                  : "text-muted-foreground",
              )}
            >
              {deskripsi.length} / {MAX_DESKRIPSI_LENGTH}
            </span>
          </div>

          <textarea
            id="field-deskripsi-layanan"
            rows={4}
            value={deskripsi}
            onChange={handleDeskripsiChange}
            placeholder="Masukkan isi penjelasan fokus layanan kesehatan..."
            className={cn(
              "w-full rounded-lg border bg-background p-2.5 text-sm transition-colors leading-relaxed",
              "focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary",
              fieldErrors.deskripsi || deskripsi.length > MAX_DESKRIPSI_LENGTH
                ? "border-red-500 focus:border-red-500 focus:ring-red-500"
                : "border-border",
            )}
          />
          {fieldErrors.deskripsi && (
            <p className="text-[11px] text-red-600">{fieldErrors.deskripsi}</p>
          )}
        </div>

        {/* Footer Actions: Kembali & Simpan */}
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
