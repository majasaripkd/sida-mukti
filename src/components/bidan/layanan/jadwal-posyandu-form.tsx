"use client";

import React, { useState, useEffect } from "react";
import { Calendar, AlertCircle, ArrowLeft, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SpinnerTimePicker } from "@/components/ui/spinner-time-picker";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import {
  RW_SASARAN_VALUES,
  getTodayJakartaDateString,
  getCurrentJakartaTimeMinutes,
  timeStringToMinutes,
  type RwSasaran,
  type JadwalPosyanduItem,
} from "@/lib/validations/schema";
import { cn } from "@/lib/utils";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import { RW_CODE_REGEX, sortKodeWilayah } from "@/lib/wilayah-config";

interface JadwalPosyanduFormProps {
  initialData?: JadwalPosyanduItem | null;
  onSave: (data: {
    id?: number;
    tanggal: string;
    jam_buka: string;
    jam_tutup: string;
    rw: RwSasaran;
  }) => Promise<void>;
  onCancel: () => void;
  isSaving: boolean;
  className?: string;
}

function extractHariClient(dateStr: string): string {
  if (!dateStr) return "—";
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return "—";
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const rawDay = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    timeZone: "Asia/Jakarta",
  }).format(date);
  return rawDay.charAt(0).toUpperCase() + rawDay.slice(1).toLowerCase();
}

/**
 * JadwalPosyanduForm — §3.4 Formulir Tambah/Edit Jadwal Posyandu
 *
 * Mengimplementasikan formulir pengisian Card View untuk satu jadwal:
 * - Tanggal: Datepicker, min date hari ini di Asia/Jakarta (§3.4.1)
 * - Hari: Otomatis dihitung dari Tanggal, read-only, badge "Terisi Otomatis" (§3.4.2, §20.1, §20.2)
 * - Jam Buka & Jam Tutup: Spinner Time Picker (§3.4.3) dengan validasi Jam Tutup > Jam Buka
 * - RW: Dropdown RW 01–RW 05 (§3.4.4)
 * - Tombol Formulir: Simpan dan Kembali (§3.5)
 * - Persistensi input bila backend gagal (§3.6)
 */
export function JadwalPosyanduForm({
  initialData,
  onSave,
  onCancel,
  isSaving,
  className,
}: JadwalPosyanduFormProps) {
  const isEdit = Boolean(initialData?.id);
  const todayJakarta = getTodayJakartaDateString();
  const { wilayah: wilayahOptions } = useWilayahOptions();
  const dynamicRwCodes = sortKodeWilayah([
    ...(wilayahOptions.active_rw_codes.length > 0
      ? wilayahOptions.active_rw_codes
      : [...RW_SASARAN_VALUES]),
    ...(initialData?.rw ? [initialData.rw] : []),
  ]);

  // Form State
  const [tanggal, setTanggal] = useState<string>(initialData?.tanggalRaw || todayJakarta);
  const [jamBuka, setJamBuka] = useState<string>(initialData?.jamBuka || "08:00");
  const [jamTutup, setJamTutup] = useState<string>(initialData?.jamTutup || "11:30");
  const [rw, setRw] = useState<RwSasaran>((initialData?.rw as RwSasaran) || "01");

  // Field Hari otomatis diekstrak dari tanggal (§3.4.2)
  const hariOtomatis = extractHariClient(tanggal);

  // Error States
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    tanggal?: string;
    jam_buka?: string;
    jam_tutup?: string;
    rw?: string;
  }>({});

  useEffect(() => {
    if (initialData) {
      setTanggal(initialData.tanggalRaw);
      setJamBuka(initialData.jamBuka);
      setJamTutup(initialData.jamTutup);
      setRw((initialData.rw as RwSasaran) || "01");
    }
  }, [initialData]);

  // Validasi Frontend Client-Side Real-Time
  const validateForm = (): boolean => {
    const errors: {
      tanggal?: string;
      jam_buka?: string;
      jam_tutup?: string;
      rw?: string;
    } = {};

    // 1. Validasi Tanggal (tidak boleh past date §3.4.1, §3.9)
    if (!tanggal) {
      errors.tanggal = "Tanggal kegiatan wajib diisi.";
    } else if (tanggal < todayJakarta) {
      errors.tanggal = "Tanggal kegiatan tidak boleh merupakan tanggal yang sudah berlalu.";
    }

    // 2. Validasi Jam Buka & Jam Tutup (§3.4.3, §3.9)
    const bukaMin = timeStringToMinutes(jamBuka);
    const tutupMin = timeStringToMinutes(jamTutup);

    if (tutupMin <= bukaMin) {
      errors.jam_tutup = "Jam Tutup wajib lebih besar daripada Jam Buka.";
    }

    // Jika tanggal sama dengan hari ini, periksa apakah jam buka belum terlewati (§3.9)
    if (tanggal === todayJakarta) {
      const currentMin = getCurrentJakartaTimeMinutes();
      if (bukaMin <= currentMin) {
        errors.jam_buka = "Untuk jadwal hari ini, Jam Buka harus berada pada waktu yang belum terlewati.";
      }
    }

    // 3. Validasi RW dinamis
    if (!RW_CODE_REGEX.test(rw)) {
      errors.rw = "Wilayah RW wajib dipilih dari daftar wilayah aktif.";
    }

    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) {
      return false;
    }

    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    try {
      setFormError(null);
      await onSave({
        id: initialData?.id,
        tanggal,
        jam_buka: jamBuka,
        jam_tutup: jamTutup,
        rw,
      });
    } catch (err: unknown) {
      // Retain unsaved draft and display error feedback to Bidan (§3.6)
      const message = getFriendlyErrorMessage(err, "Gagal menyimpan jadwal posyandu.", "bidan/layanan/jadwal-form");
      setFormError(message);
    }
  };

  return (
    <div
      className={cn(
        "op-reveal rounded-2xl border bg-card p-6 shadow-sm",
        className
      )}
    >
      <div className="pb-4 mb-6 border-b">
        <h3 className="text-lg font-bold text-foreground">
          {isEdit ? "Edit Jadwal Posyandu" : "Tambah Jadwal Posyandu"}
        </h3>
      </div>

      {formError && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-destructive">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="text-sm font-medium leading-relaxed">{formError}</div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* FIELD 1: TANGGAL (§3.4.1) */}
          <div className="space-y-2">
            <label
              htmlFor="jadwal-tanggal"
              className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"
            >
              <Calendar className="h-3.5 w-3.5 text-primary" />
              Tanggal Kegiatan
            </label>
            <DatepickerDMY
              id="jadwal-tanggal"
              min={todayJakarta}
              value={tanggal}
              onChange={(newVal) => {
                setTanggal(newVal);
                setFieldErrors((prev) => ({ ...prev, tanggal: undefined }));
              }}
              disabled={isSaving}
              hasError={Boolean(fieldErrors.tanggal)}
              triggerClassName="h-11 rounded-xl text-sm"
              placeholder="Pilih tanggal kegiatan (HH/BB/TTTT)"
            />
            {fieldErrors.tanggal && (
              <p className="text-xs text-destructive">{fieldErrors.tanggal}</p>
            )}
            <p className="text-[11px] text-muted-foreground">
              Pengguna tidak dapat memilih tanggal yang telah berlalu.
            </p>
          </div>

          {/* FIELD 2: HARI (READ-ONLY, TERISI OTOMATIS) (§3.4.2, §20.1, §20.2) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="jadwal-hari"
                className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Hari Operasional
              </label>
              <Badge variant="info" className="text-[10px] font-bold text-black">Terisi Otomatis</Badge>
            </div>
            <input
              id="jadwal-hari"
              type="text"
              readOnly
              disabled
              value={hariOtomatis}
              className="flex h-11 w-full rounded-xl border border-input bg-muted/50 px-3 py-2 text-sm font-semibold text-foreground cursor-not-allowed select-none shadow-xs"
            />
            <p className="text-[11px] text-muted-foreground">
              Hari diisi otomatis oleh sistem berdasarkan input tanggal.
            </p>
          </div>

          {/* FIELD 3: JAM BUKA (SPINNER TIME PICKER) (§3.4.3) */}
          <div className="space-y-2">
            <SpinnerTimePicker
              id="jadwal-jam-buka"
              label="Jam Buka Pelayanan"
              value={jamBuka}
              onChange={(newVal) => {
                setJamBuka(newVal);
                setFieldErrors((prev) => ({ ...prev, jam_buka: undefined }));
              }}
              disabled={isSaving}
              error={fieldErrors.jam_buka}
            />
            <p className="text-[11px] text-muted-foreground">
              Waktu dimulainya pemeriksaan Posyandu.
            </p>
          </div>

          {/* FIELD 4: JAM TUTUP (SPINNER TIME PICKER) (§3.4.3) */}
          <div className="space-y-2">
            <SpinnerTimePicker
              id="jadwal-jam-tutup"
              label="Jam Tutup Pelayanan"
              value={jamTutup}
              onChange={(newVal) => {
                setJamTutup(newVal);
                setFieldErrors((prev) => ({ ...prev, jam_tutup: undefined }));
              }}
              disabled={isSaving}
              error={fieldErrors.jam_tutup}
            />
            <p className="text-[11px] text-muted-foreground">
              Jam Tutup wajib lebih besar daripada Jam Buka.
            </p>
          </div>

          {/* FIELD 5: RW (DROPDOWN RW 01 - RW 05) (§3.4.4) */}
          <div className="space-y-2 md:col-span-2">
            <label
              htmlFor="jadwal-rw"
              className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Wilayah Sasaran (RW)
            </label>
            <select
              id="jadwal-rw"
              value={rw}
              onChange={(e) => {
                setRw(e.target.value as RwSasaran);
                setFieldErrors((prev) => ({ ...prev, rw: undefined }));
              }}
              disabled={isSaving}
              className={cn(
                "flex h-11 w-full rounded-xl border bg-background px-3 py-2 text-sm shadow-xs",
                "transition-all duration-300 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20",
                fieldErrors.rw ? "border-destructive" : "border-input"
              )}
            >
              {dynamicRwCodes.map((rwVal) => (
                <option key={rwVal} value={rwVal}>
                  RW {rwVal}
                </option>
              ))}
            </select>
            {fieldErrors.rw && (
              <p className="text-xs text-destructive">{fieldErrors.rw}</p>
            )}
          </div>
        </div>

        {/* TOMBOL FORMULIR (§3.5) */}
        <div className="flex items-center justify-end gap-3 pt-6 border-t">
          {/* Tombol Kembali (§3.5) */}
          <Button
            id="jadwal-form-kembali-btn"
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isSaving}
          >
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Kembali
          </Button>

          {/* Tombol Simpan (§3.5, §18.5: Loading Spinner Tak Henti) */}
          <Button
            id="jadwal-form-simpan-btn"
            type="submit"
            variant="default"
            isLoading={isSaving}
            loadingLabel="Menyimpan..."
            disabled={isSaving}
          >
            <Check className="h-4 w-4 mr-1.5" />
            Simpan Jadwal
          </Button>
        </div>
      </form>
    </div>
  );
}
