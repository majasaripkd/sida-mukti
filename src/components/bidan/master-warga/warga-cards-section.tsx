"use client";

import React, { useState, useEffect, useRef } from "react";
import { UserX, AlertCircle, CheckCircle2, Loader2, ClipboardList, Edit } from "lucide-react";
import { cn, formatJenisKelamin } from "@/lib/utils";
import { CardGrid } from "@/components/ui/card-grid";
import { DataCard, CardFieldConfig } from "@/components/ui/card";
import { OperationalCardSkeleton, OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import { ActionViewModal, FieldData } from "@/components/ui/action-view-modal";
import { ActionEditModal } from "@/components/ui/action-edit-modal";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import { NikSementaraBadge } from "@/components/ui/nik-sementara-badge";
import { PESAN_NIK_SUDAH_TERDAFTAR } from "@/lib/validations/schema";
import { ModalDetailSkriningBidan } from "./modal-detail-skrining-bidan";
import { ModalEditSkriningBidan } from "./modal-edit-skrining-bidan";
import type { WargaWithDerived } from "@/server/data";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
} from "@/lib/fetch-client";

interface WargaCardsSectionProps {
  wargaList: WargaWithDerived[];
  total: number;
  isLoading: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  onWargaUpdated?: (updatedWarga: WargaWithDerived) => void;
  /** Mode pratinjau (read-only): hanya menampilkan aksi kartu Lihat Detail. */
  readOnly?: boolean;
  className?: string;
}

export function WargaCardsSection({
  wargaList,
  total,
  isLoading,
  hasMore,
  onLoadMore,
  onWargaUpdated,
  readOnly = false,
  className,
}: WargaCardsSectionProps) {
  // Modal states
  const [viewingWarga, setViewingWarga] = useState<WargaWithDerived | null>(null);
  const [editingWarga, setEditingWarga] = useState<WargaWithDerived | null>(null);
  const [detailSkriningWarga, setDetailSkriningWarga] = useState<WargaWithDerived | null>(null);
  const [editSkriningWarga, setEditSkriningWarga] = useState<WargaWithDerived | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState<boolean>(false);

  // Edit form state
  const [editFormData, setEditFormData] = useState<{
    nik: string;
    nama: string;
    jenis_kelamin: string;
    tanggal_lahir: string;
    no_kk: string;
    status_keluarga: string;
    status_pernikahan: string;
    nama_pasangan: string;
    nama_ayah: string;
    nama_ibu: string;
    rt_rw: string;
    domisili: string;
    alamat: string;
    no_hp: string;
    status_keaktifan_warga: string;
    tanggal_meninggal?: string;
  }>({
    nik: "",
    nama: "",
    jenis_kelamin: "Laki-laki",
    tanggal_lahir: "",
    no_kk: "",
    status_keluarga: "Kepala Keluarga",
    status_pernikahan: "Belum Kawin",
    nama_pasangan: "",
    nama_ayah: "",
    nama_ibu: "",
    rt_rw: "",
    domisili: "Warga Asli",
    alamat: "",
    no_hp: "",
    status_keaktifan_warga: "Aktif",
  });

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Real-time debounced NIK uniqueness check for Edit modal (§14.3, §14.4)
  const [editNikChecking, setEditNikChecking] = useState<boolean>(false);
  const [editNikError, setEditNikError] = useState<string | null>(null);
  const [editNikValid, setEditNikValid] = useState<boolean>(true);
  const editNikTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const isEditingLocked =
    editingWarga?.status_keaktifan_warga === "Meninggal" ||
    editingWarga?.status_keaktifan_warga === "Pindah";

  // Debounced NIK uniqueness check on Edit (§14.3, §14.4)
  useEffect(() => {
    if (!editingWarga || isEditingLocked) {
      setEditNikError(null);
      setEditNikValid(true);
      setEditNikChecking(false);
      return;
    }

    const trimmed = editFormData.nik?.trim() || "";

    // Jika NIK tidak diubah dari nilai semula, tidak dianggap duplikat (§14.3)
    if (trimmed === editingWarga.nik) {
      setEditNikError(null);
      setEditNikValid(true);
      setEditNikChecking(false);
      return;
    }

    if (trimmed.length !== 16) {
      setEditNikValid(false);
      if (trimmed.length > 0 && !/^\d+$/.test(trimmed)) {
        setEditNikError("NIK hanya boleh berisi angka.");
      } else {
        setEditNikError("NIK harus berjumlah tepat 16 digit angka.");
      }
      setEditNikChecking(false);
      return;
    }

    if (!/^\d{16}$/.test(trimmed)) {
      setEditNikError("NIK hanya boleh berisi angka.");
      setEditNikValid(false);
      setEditNikChecking(false);
      return;
    }

    setEditNikChecking(true);
    setEditNikError(null);
    setEditNikValid(false);

    const controller = new AbortController();
    if (editNikTimeoutRef.current) clearTimeout(editNikTimeoutRef.current);
    editNikTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await fetchClient(
          `/api/warga/check-nik?nik=${encodeURIComponent(trimmed)}&excludeId=${editingWarga.id}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 10_000,
            signal: controller.signal,
            errorContext: "bidan/warga-cards-check-nik",
          },
        );
        const data = await readJsonSafely<{ isUnique?: boolean }>(res);
        if (!res.ok || !data || typeof data.isUnique !== "boolean") {
          setEditNikValid(false);
          return;
        }
        if (data.isUnique) {
          setEditNikValid(true);
          setEditNikError(null);
        } else {
          setEditNikValid(false);
          // §14.4 Teks "NIK sudah terdaftar." ditampilkan secara otomatis
          setEditNikError(PESAN_NIK_SUDAH_TERDAFTAR);
        }
      } catch (err) {
        if (isAbortError(err)) return;
        setEditNikValid(false);
      } finally {
        if (!controller.signal.aborted) {
          setEditNikChecking(false);
        }
      }
    }, 350);

    return () => {
      controller.abort();
      if (editNikTimeoutRef.current) clearTimeout(editNikTimeoutRef.current);
    };
  }, [editFormData.nik, editingWarga, isEditingLocked]);

  // Open View Modal
  const handleOpenView = (warga: WargaWithDerived) => {
    setViewingWarga(warga);
  };

  // Open Edit Modal
  const handleOpenEdit = (warga: WargaWithDerived) => {
    setEditingWarga(warga);
    setErrorMessage(null);
    setSuccessMessage(null);
    setEditNikError(null);
    setEditNikValid(true);
    setEditNikChecking(false);

    // Format tanggal_lahir to YYYY-MM-DD
    const tglLahirStr = warga.tanggal_lahir
      ? new Date(warga.tanggal_lahir).toISOString().split("T")[0] ?? ""
      : "";

    const tglMeninggalStr = warga.tanggal_meninggal
      ? new Date(warga.tanggal_meninggal).toISOString()
      : "";

    setEditFormData({
      nik: warga.nik,
      nama: warga.nama,
      jenis_kelamin: warga.jenis_kelamin,
      tanggal_lahir: tglLahirStr,
      no_kk: warga.no_kk,
      status_keluarga: warga.status_keluarga,
      status_pernikahan: warga.status_pernikahan,
      nama_pasangan: warga.nama_pasangan ?? "",
      nama_ayah: warga.nama_ayah ?? "",
      nama_ibu: warga.nama_ibu ?? "",
      rt_rw: warga.rt_rw,
      domisili: warga.domisili || "Warga Asli",
      alamat: warga.alamat ?? "",
      no_hp: warga.no_hp ?? "",
      status_keaktifan_warga: warga.status_keaktifan_warga,
      tanggal_meninggal: tglMeninggalStr,
    });
  };

  // Save Edit Handler
  const handleSaveEdit = async () => {
    if (!editingWarga) return;

    // §14.4 Cegah penyimpanan jika NIK duplikat
    if (!isEditingLocked && editNikError) {
      setErrorMessage(editNikError);
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const isMeninggalOrPindah =
        editingWarga.status_keaktifan_warga === "Meninggal" ||
        editingWarga.status_keaktifan_warga === "Pindah";

      const payload: Record<string, unknown> = isMeninggalOrPindah
        ? {
          status_keaktifan_warga: editFormData.status_keaktifan_warga,
          tanggal_meninggal:
            editFormData.status_keaktifan_warga === "Meninggal"
              ? editFormData.tanggal_meninggal || new Date().toISOString()
              : undefined,
        }
        : {
          nik: editFormData.nik,
          nama: editFormData.nama,
          jenis_kelamin: editFormData.jenis_kelamin,
          tanggal_lahir: editFormData.tanggal_lahir,
          no_kk: editFormData.no_kk,
          status_keluarga: editFormData.status_keluarga,
          status_pernikahan: editFormData.status_pernikahan,
          nama_pasangan: editFormData.nama_pasangan || null,
          nama_ayah: editFormData.nama_ayah || null,
          nama_ibu: editFormData.nama_ibu || null,
          rt_rw: editFormData.rt_rw,
          domisili: editFormData.domisili,
          alamat: editFormData.alamat || null,
          no_hp: editFormData.no_hp || null,
          status_keaktifan_warga: editFormData.status_keaktifan_warga,
          tanggal_meninggal:
            editFormData.status_keaktifan_warga === "Meninggal"
              ? editFormData.tanggal_meninggal || new Date().toISOString()
              : undefined,
        };

      const res = await fetchClient(`/api/bidan/master-warga/warga/${editingWarga.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        retries: 0,
        timeoutMs: 20_000,
        errorContext: "bidan/warga-cards-edit-save",
      });

      const json = await readJsonSafely<{
        success?: boolean;
        data?: WargaWithDerived;
        error?: string;
        message?: string;
      }>(res);
      if (!res.ok || !json?.success || !json.data) {
        throw new Error(
          extractResponseErrorMessage(json, "Gagal memperbarui data warga."),
        );
      }

      const latestWarga: WargaWithDerived = json.data;
      if (latestWarga && onWargaUpdated) {
        onWargaUpdated(latestWarga);
      }
      setEditingWarga(null);
      setShowSuccessModal(true);
    } catch (err: unknown) {
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat menyimpan perubahan.",
          "bidan/warga-cards-edit-save",
        ),
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Convert Warga data to View Modal Fields (§7.1, _Global/03.md §17.1, §21.1)
  // Menampilkan seluruh 21 field master_warga secara terstruktur dalam format Label & Nilai
  const getViewModalData = (w: WargaWithDerived): FieldData[] => {
    const tglLahirFormatted = w.tanggal_lahir
      ? new Date(w.tanggal_lahir).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
      : "-";

    const tglMeninggalFormatted = w.tanggal_meninggal
      ? new Date(w.tanggal_meninggal).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
      : "-";

    const createdAtFormatted = w.created_at
      ? new Date(w.created_at).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
      : "-";

    const updatedAtFormatted = w.updated_at
      ? new Date(w.updated_at).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
      : "-";

    const isSementara = w.is_nik_sementara || w.nik.startsWith("99");

    return [
      // ID Warga disembunyikan dari tampilan
      {
        label: "NIK",
        value: (
          <span className="inline-flex items-center gap-1.5">
            <span>{w.nik}</span>
            {isSementara && <NikSementaraBadge />}
          </span>
        ),
      },
      { label: "Nama Lengkap", value: w.nama },
      { label: "Jenis Kelamin", value: formatJenisKelamin(w.jenis_kelamin) },
      { label: "Tanggal Lahir", value: tglLahirFormatted },
      {
        label: "Usia",
        value: `${w.usia} tahun`,
      },
      {
        label: "Usia Bulan",
        value: `${w.usia_bulan} bulan`,
      },
      { label: "Sasaran Individu", value: w.sasaran_individu },
      { label: "Nomor KK", value: w.no_kk },
      { label: "Status Hubungan Keluarga", value: w.status_keluarga },
      { label: "Status Pernikahan", value: w.status_pernikahan },
      { label: "Nama Pasangan", value: w.nama_pasangan || "-" },
      { label: "Nama Ayah", value: w.nama_ayah || "-" },
      { label: "Nama Ibu", value: w.nama_ibu || "-" },
      { label: "RT/RW", value: w.rt_rw },
      { label: "Alamat", value: w.alamat || "-" },
      { label: "Domisili", value: w.domisili || "Warga Asli" },
      { label: "Nomor HP", value: w.no_hp || "-" },
      { label: "Status Medis", value: w.status_medis || "-" },
      { label: "Status Keaktifan", value: w.status_keaktifan_warga },
      { label: "Tanggal Meninggal", value: tglMeninggalFormatted },
      { label: "Waktu Ditambahkan", value: createdAtFormatted },
      { label: "Waktu Terakhir Diperbarui", value: updatedAtFormatted },
    ];
  };

  return (
    <div className={cn("flex flex-col space-y-4", className)}>
      {/* ── Subtitle / Counter Info ── */}
      <div
        style={revealStyle(175)}
        className="op-reveal flex items-center justify-between text-xs text-gray-500 px-1"
      >
        <span>
          Menampilkan {wargaList.length} dari {total} warga terdaftar
        </span>
      </div>

      {/* ── Loading Skeleton / Zero-State / Card Grid ── */}
      {wargaList.length === 0 && isLoading ? (
        <OperationalCardSkeleton
          count={8}
          baseDelayMs={20}
          gridClassName="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        />
      ) : wargaList.length === 0 && !isLoading ? (
        <div
          style={revealStyle(OP_REVEAL_DELAY.content)}
          className="op-reveal flex flex-col items-center justify-center p-12 bg-white rounded-2xl border border-dashed border-gray-200 text-center"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-50 text-gray-400 mb-3">
            <UserX className="h-6 w-6 stroke-[1.5]" />
          </div>
          <p className="text-sm font-semibold text-gray-800">
            Tidak ada data warga ditemukan
          </p>
          <p className="text-xs text-gray-400 mt-1 max-w-sm">
            Coba ubah kriteria filter, wilayah RW, atau kata kunci pencarian Anda.
          </p>
        </div>
      ) : (
        /* ── Card View Grid with Infinite Scroll (§6.1, §6.2, §13.1, §13.2) ── */
        <CardGrid
          isLoading={isLoading}
          hasMore={hasMore}
          onLoadMore={onLoadMore}
          baseDelayMs={205}
          batchSize={16}
        >
          {wargaList.map((warga) => {
            // Tepat 5 field tampilan kartu depan (§6.3):
            // 1. id, 2. nik, 3. nama, 4. jenis_kelamin, 5. status_keaktifan_warga
            const fields: CardFieldConfig[] = [
              { key: "id", label: "ID", value: warga.id, slot: "id" },
              { key: "nama", label: "Nama", value: warga.nama, slot: "nama" },
              {
                key: "nik",
                label: "NIK",
                value: warga.nik,
                slot: "nik",
                isNikSementara: warga.is_nik_sementara || warga.nik.startsWith("99"),
              },
              {
                key: "jenis_kelamin",
                label: "Jenis Kelamin",
                value: formatJenisKelamin(warga.jenis_kelamin),
                slot: "jenis_kelamin",
              },
              {
                key: "status_keaktifan_warga",
                label: "Status Keaktifan",
                value: warga.status_keaktifan_warga,
              },
            ];

            return (
              <DataCard
                key={warga.id}
                fields={fields}
                entityType="warga"
                actions={
                  readOnly
                    ? [
                      {
                        type: "lihat",
                        label: "Lihat Detail",
                        onClick: () => handleOpenView(warga),
                      },
                    ]
                    : [
                      {
                        type: "lihat",
                        label: "Lihat Detail",
                        onClick: () => handleOpenView(warga),
                      },
                      {
                        type: "edit",
                        label: "Edit Data",
                        onClick: () => handleOpenEdit(warga),
                      },
                      {
                        type: "detail_skrining",
                        label: "Lihat Rincian Skrining",
                        icon: <ClipboardList className="h-4 w-4" />,
                        onClick: () => setDetailSkriningWarga(warga),
                      },
                      {
                        type: "edit_skrining",
                        label: "Edit Hasil Skrining",
                        icon: <Edit className="h-4 w-4" />,
                        onClick: () => setEditSkriningWarga(warga),
                      },
                    ]
                }
              />
            );
          })}
        </CardGrid>
      )}

      {/* ── Pop-Up Aksi Lihat (§7.1, _Global/03.md §17.1) ── */}
      {viewingWarga && (
        <ActionViewModal
          isOpen={true}
          onClose={() => setViewingWarga(null)}
          title={`Detail Warga — ${viewingWarga.nama}`}
          data={getViewModalData(viewingWarga)}
        />
      )}

      {/* ── Pop-Up Aksi Edit (§8, §8.2, _Global/03.md §17.2) ── */}
      {!readOnly && editingWarga && (
        <ActionEditModal
          isOpen={true}
          onClose={() => setEditingWarga(null)}
          title={`Edit Warga — ${editingWarga.nama}`}
          onSave={handleSaveEdit}
          isSaving={isSaving}
          isSaveDisabled={!isEditingLocked && (Boolean(editNikError) || editNikChecking || !editNikValid)}
        >
          <div className="flex flex-col space-y-3.5">
            {/* Alert / Notice for Locked state on Meninggal or Pindah (§8.2) */}
            {isEditingLocked ? (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    Status: {editingWarga.status_keaktifan_warga} (Field Terkunci)
                  </p>
                  <p className="mt-0.5 text-amber-800">
                    Berdasarkan aturan sistem, seluruh field master warga dalam kondisi
                    terkunci (locked). Bidan hanya diperbolehkan mengubah status keaktifan untuk
                    memperbaiki kesalahan pencatatan status.
                  </p>
                </div>
              </div>
            ) : null}

            {/* Error & Success Feedback */}
            {errorMessage && (
              <div className="flex items-center gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {successMessage && (
              <div className="flex items-center gap-2 p-2.5 rounded-lg bg-green-50 border border-green-200 text-green-700 text-xs">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            {/* Field Status Keaktifan (Selalu dapat diubah oleh Bidan sesuai §8.2) */}
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-gray-700">
                Status Keaktifan Warga <span className="text-red-500">*</span>
              </label>
              <select
                value={editFormData.status_keaktifan_warga}
                onChange={(e) =>
                  setEditFormData({
                    ...editFormData,
                    status_keaktifan_warga: e.target.value,
                  })
                }
                className={cn(
                  "h-9 w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800",
                  "focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20",
                )}
              >
                <option value="Aktif">Aktif</option>
                <option value="Meninggal">Meninggal</option>
                <option value="Pindah">Pindah</option>
              </select>
            </div>

            {/* Jika diubah ke Meninggal, wajib isi tanggal_meninggal */}
            {editFormData.status_keaktifan_warga === "Meninggal" && (
              <div className="flex flex-col space-y-1">
                <label htmlFor="edit-warga-tanggal-meninggal" className="text-xs font-semibold text-gray-700">
                  Tanggal Meninggal <span className="text-red-500">*</span>
                </label>
                <DatepickerDMY
                  id="edit-warga-tanggal-meninggal"
                  name="tanggal_meninggal"
                  max={new Date().toISOString().split("T")[0]}
                  value={
                    editFormData.tanggal_meninggal
                      ? editFormData.tanggal_meninggal.split("T")[0]
                      : ""
                  }
                  onChange={(newVal) =>
                    setEditFormData({
                      ...editFormData,
                      tanggal_meninggal: newVal
                        ? new Date(newVal).toISOString()
                        : "",
                    })
                  }
                  triggerClassName="h-9 rounded-lg text-xs"
                  placeholder="Pilih tanggal meninggal (HH/BB/TTTT)"
                />
              </div>
            )}

            {/* ── Regular Fields (Locked jika Meninggal/Pindah) ── */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-gray-100">
              {/* NIK */}
              <div className="flex flex-col space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-gray-700">
                    NIK
                  </label>
                  <div className="flex items-center gap-1.5">
                    {editNikChecking && (
                      <span className="flex items-center gap-1 text-[11px] text-gray-500">
                        <Loader2 className="h-3 w-3 animate-spin text-green-600" />
                        Memeriksa NIK…
                      </span>
                    )}
                    {editNikValid && editFormData.nik !== editingWarga.nik && (
                      <span className="flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        NIK Tersedia
                      </span>
                    )}
                    {editingWarga.nik.startsWith("99") && <NikSementaraBadge />}
                  </div>
                </div>
                <input
                  type="text"
                  maxLength={16}
                  disabled={isEditingLocked}
                  value={editFormData.nik}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, nik: e.target.value })
                  }
                  placeholder="16 digit angka KTP"
                  className={cn(
                    "h-9 w-full rounded-lg border px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500 border-gray-200",
                    !isEditingLocked && editNikError && "border-red-400 bg-red-50/30 focus:border-red-500",
                    !isEditingLocked && editNikValid && editFormData.nik !== editingWarga.nik && "border-emerald-400 bg-emerald-50/20",
                    !isEditingLocked && !editNikError && (editFormData.nik === editingWarga.nik || !editNikValid) && "border-gray-200",
                  )}
                />
                {/* Pesan NIK Terdaftar otomatis pada Edit (§14.4) */}
                {!isEditingLocked && editNikError && (
                  <span className="text-[11px] font-medium text-red-600 flex items-center gap-1 mt-0.5">
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    {editNikError}
                  </span>
                )}
              </div>

              {/* Nama */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  maxLength={100}
                  disabled={isEditingLocked}
                  value={editFormData.nama}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, nama: e.target.value })
                  }
                  placeholder="Contoh: Siti Aminah"
                  className={cn(
                    "h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500",
                  )}
                />
              </div>

              {/* Jenis Kelamin */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  Jenis Kelamin
                </label>
                <select
                  disabled={isEditingLocked}
                  value={editFormData.jenis_kelamin}
                  onChange={(e) =>
                    setEditFormData({
                      ...editFormData,
                      jenis_kelamin: e.target.value,
                    })
                  }
                  className={cn(
                    "h-9 w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500",
                  )}
                >
                  <option value="Laki-laki">Laki-Laki</option>
                  <option value="Perempuan">Perempuan</option>
                </select>
              </div>

              {/* Tanggal Lahir */}
              <div className="flex flex-col space-y-1">
                <label htmlFor="edit-warga-tanggal-lahir" className="text-xs font-semibold text-gray-700">
                  Tanggal Lahir
                </label>
                <DatepickerDMY
                  id="edit-warga-tanggal-lahir"
                  name="tanggal_lahir"
                  disabled={isEditingLocked}
                  value={editFormData.tanggal_lahir}
                  onChange={(newVal) =>
                    setEditFormData({
                      ...editFormData,
                      tanggal_lahir: newVal,
                    })
                  }
                  max={new Date().toISOString().split("T")[0]}
                  triggerClassName="h-9 rounded-lg text-xs"
                  placeholder="Pilih tanggal lahir"
                  align="right"
                />
              </div>

              {/* No. KK */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  Nomor KK
                </label>
                <input
                  type="text"
                  maxLength={16}
                  disabled={isEditingLocked}
                  value={editFormData.no_kk}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, no_kk: e.target.value })
                  }
                  placeholder="16 digit nomor KK"
                  className={cn(
                    "h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500",
                  )}
                />
              </div>

              {/* RT/RW */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  RT/RW (contoh: 01/05)
                </label>
                <input
                  type="text"
                  maxLength={5}
                  disabled={isEditingLocked}
                  value={editFormData.rt_rw}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, rt_rw: e.target.value })
                  }
                  placeholder="Contoh: 01/05"
                  className={cn(
                    "h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500",
                  )}
                />
              </div>

              {/* Domisili */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  Domisili
                </label>
                <select
                  disabled={isEditingLocked}
                  value={editFormData.domisili}
                  onChange={(e) =>
                    setEditFormData({
                      ...editFormData,
                      domisili: e.target.value,
                    })
                  }
                  className={cn(
                    "h-9 w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500",
                  )}
                >
                  <option value="Warga Asli">Warga Asli</option>
                  <option value="Warga Luar">Warga Luar</option>
                </select>
              </div>

              {/* Status Keluarga */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  Status Hubungan Keluarga
                </label>
                <select
                  disabled={isEditingLocked}
                  value={editFormData.status_keluarga}
                  onChange={(e) =>
                    setEditFormData({
                      ...editFormData,
                      status_keluarga: e.target.value,
                    })
                  }
                  className={cn(
                    "h-9 w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500",
                  )}
                >
                  <option value="Kepala Keluarga">Kepala Keluarga</option>
                  <option value="Istri">Istri</option>
                  <option value="Anak">Anak</option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>

              {/* Status Pernikahan */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  Status Pernikahan
                </label>
                <select
                  disabled={isEditingLocked}
                  value={editFormData.status_pernikahan}
                  onChange={(e) =>
                    setEditFormData({
                      ...editFormData,
                      status_pernikahan: e.target.value,
                    })
                  }
                  className={cn(
                    "h-9 w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500",
                  )}
                >
                  <option value="Belum Kawin">Belum Kawin</option>
                  <option value="Kawin">Kawin</option>
                  <option value="Cerai Hidup">Cerai Hidup</option>
                  <option value="Cerai Mati">Cerai Mati</option>
                </select>
              </div>

              {/* Nama Pasangan */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  Nama Pasangan (opsional)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  disabled={isEditingLocked}
                  value={editFormData.nama_pasangan}
                  onChange={(e) =>
                    setEditFormData({
                      ...editFormData,
                      nama_pasangan: e.target.value,
                    })
                  }
                  placeholder="Nama suami atau istri"
                  className={cn(
                    "h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500",
                  )}
                />
              </div>

              {/* No HP */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  Nomor HP (opsional)
                </label>
                <input
                  type="text"
                  maxLength={15}
                  disabled={isEditingLocked}
                  value={editFormData.no_hp}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, no_hp: e.target.value })
                  }
                  placeholder="Contoh: 081234567890"
                  className={cn(
                    "h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500",
                  )}
                />
              </div>

              {/* Nama Ayah */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  Nama Ayah (opsional)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  disabled={isEditingLocked}
                  value={editFormData.nama_ayah}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, nama_ayah: e.target.value })
                  }
                  placeholder="Nama ayah kandung"
                  className={cn(
                    "h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500",
                  )}
                />
              </div>

              {/* Nama Ibu */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  Nama Ibu (opsional)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  disabled={isEditingLocked}
                  value={editFormData.nama_ibu}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, nama_ibu: e.target.value })
                  }
                  placeholder="Nama ibu kandung"
                  className={cn(
                    "h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500",
                  )}
                />
              </div>

              {/* Alamat */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs font-semibold text-gray-700">
                  Alamat (opsional)
                </label>
                <input
                  type="text"
                  maxLength={255}
                  disabled={isEditingLocked}
                  value={editFormData.alamat}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, alamat: e.target.value })
                  }
                  placeholder="Contoh: Jl. Kenanga No. 5"
                  className={cn(
                    "h-9 w-full rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800",
                    "focus:border-green-500 focus:outline-none",
                    isEditingLocked && "bg-gray-100 cursor-not-allowed text-gray-500",
                  )}
                />
              </div>
            </div>

            {/* Status Medis (§9.1: Bidan tidak diperbolehkan mengubah status_medis) */}
            <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-500">
              <span className="font-semibold text-gray-700">
                Status Medis: {editingWarga.status_medis ?? "None (Status Usia)"}
              </span>
              <p className="mt-0.5 text-gray-400">
                Field status medis hanya dikelola oleh Kader di Meja Pendaftaran
              </p>
            </div>
          </div>
        </ActionEditModal>
      )}

      {/* ── Pop-Up Detail Rincian Skrining Modul Bidan ── */}
      {!readOnly && detailSkriningWarga && (
        <ModalDetailSkriningBidan
          isOpen={true}
          onClose={() => setDetailSkriningWarga(null)}
          warga={detailSkriningWarga}
        />
      )}

      {/* ── Pop-Up Edit Hasil Skrining Modul Bidan ── */}
      {!readOnly && editSkriningWarga && (
        <ModalEditSkriningBidan
          isOpen={true}
          onClose={() => setEditSkriningWarga(null)}
          warga={editSkriningWarga}
        />
      )}

      {/* ── Pop-Up Konfirmasi Berhasil Diperbarui ── */}
      {!readOnly && (
      <Modal
        isOpen={showSuccessModal}
        onClose={() => setShowSuccessModal(false)}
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
            <h4 className="text-base font-bold text-gray-900">
              Warga telah diperbarui
            </h4>
            <p className="text-xs text-gray-500 leading-relaxed max-w-xs">
              Perubahan data warga berhasil disimpan ke dalam sistem.
            </p>
          </div>

          <div className="pt-2 w-full">
            <Button
              id="edit-warga-success-btn"
              type="button"
              variant="default"
              onClick={() => setShowSuccessModal(false)}
              className="w-full text-xs h-10 rounded-xl font-semibold shadow-sm"
            >
              Selesai
            </Button>
          </div>
        </div>
      </Modal>
      )}
    </div>
  );
}
