"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  UserCheck,
  AlertTriangle,
  ArrowLeft,
  UserPlus2,
  Loader2,
  CheckCircle2,
  Info,
  ChevronDown,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { NikSementaraBadge } from "@/components/ui/nik-sementara-badge";
import { cn, formatJenisKelamin } from "@/lib/utils";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";
import { updateStatusMedisAction } from "@/server/actions";
import type { WargaWithDerived } from "@/server/data";
import {
  getAmbangUsia,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";

interface KonfirmasiIdentitasModalProps {
  isOpen: boolean;
  onClose: () => void;
  warga: WargaWithDerived | null;
  onDaftarWarga?: (warga: WargaWithDerived) => void;
  onWargaUpdated?: (warga: WargaWithDerived) => void;
  isProcessing?: boolean;
  aturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
}

function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "-";
  try {
    const d = typeof date === "string" ? new Date(date) : date;
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return "-";
  }
}

function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return "-";
  try {
    const d = typeof date === "string" ? new Date(date) : date;
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "-";
  }
}

function formatValue(value: unknown): React.ReactNode {
  if (value === null || value === undefined || value === "") {
    return "-";
  }
  return String(value);
}

/**
 * Pop-up Modal Konfirmasi Identitas
 *
 * Source:
 * - _Spesifik/Pendaftaran_Pendaftaran.md:
 *   - §6.2 Pop-up Konfirmasi Identitas
 *   - §7.1 Proteksi Status Keaktifan Warga (Meninggal/Pindah -> button disabled)
 *   - §8.1 - §8.6 Pembaruan Status Medis:
 *     - §8.1 Dropdown di pojok kanan atas, hanya ditampilkan jika memenuhi eligibility
 *     - §8.2 Opsi: "Tidak ada", "Ibu Hamil", "Ibu Nifas", "Ibu Menyusui"
 *     - §8.3 Mapping "Tidak ada" -> NULL
 *     - §8.4 Update backend master_warga.status_medis
 *     - §8.5 Loading indicator & teks sukses: “Status telah diganti”
 *     - §8.6 Validasi backend: perempuan dan usia < 60 tahun
 * - _Global/02.md: §1.1 s.d. §1.21 (21 field canonical master_warga)
 * - _Global/03.md: §8.3 Standarisasi Terminologi Field, §18.1 Modal, §18.5 Loading Spinner
 */
export function KonfirmasiIdentitasModal({
  isOpen,
  onClose,
  warga,
  onDaftarWarga,
  onWargaUpdated,
  isProcessing = false,
  aturanStatusUsia,
}: KonfirmasiIdentitasModalProps) {
  const ambang = getAmbangUsia(aturanStatusUsia);
  const [currentWarga, setCurrentWarga] = useState<WargaWithDerived | null>(warga);
  const [selectedStatusMedis, setSelectedStatusMedis] = useState<string>("Tidak ada");
  const [isUpdatingStatusMedis, setIsUpdatingStatusMedis] = useState<boolean>(false);
  const [statusMedisSuccessMessage, setStatusMedisSuccessMessage] = useState<string | null>(null);
  const [statusMedisErrorMessage, setStatusMedisErrorMessage] = useState<string | null>(null);
  const [showStatusMedisTooltip, setShowStatusMedisTooltip] = useState<boolean>(false);
  const successTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    setCurrentWarga(warga);
    const isWargaUnderMin =
      warga?.jenis_kelamin === "Perempuan" &&
      warga.usia < ambang.statusMedisMinTahun;
    setSelectedStatusMedis(
      isWargaUnderMin ? "Tidak ada" : (warga?.status_medis ?? "Tidak ada"),
    );
    setStatusMedisSuccessMessage(null);
    setStatusMedisErrorMessage(null);
    setShowStatusMedisTooltip(false);
  }, [warga, ambang.statusMedisMinTahun]);

  useEffect(() => {
    return () => {
      if (successTimeoutRef.current) {
        clearTimeout(successTimeoutRef.current);
      }
    };
  }, []);

  if (!currentWarga) return null;

  // §7.1 Proteksi Status Keaktifan Warga:
  // Tombol "Daftar Warga" harus dinonaktifkan pada UI jika Meninggal atau Pindah
  const isLocked =
    currentWarga.status_keaktifan_warga === "Meninggal" ||
    currentWarga.status_keaktifan_warga === "Pindah";

  // §8.1 Eligibility UI Status Medis:
  // Dropdown hanya ditampilkan untuk sasaran yang memenuhi eligibility Status Medis:
  // - Sasaran perempuan (§8.6)
  // - Sasaran yang belum mencapai batas usia Lansia (mengikuti aturan Status Usia aktif)
  // - Warga bukan Meninggal
  const isEligibleStatusMedis =
    currentWarga.jenis_kelamin === "Perempuan" &&
    currentWarga.usia < ambang.lansiaMinTahun &&
    currentWarga.status_keaktifan_warga !== "Meninggal";

  // Opsi dropdown Status Medis di-disable dan dikunci ke "Tidak ada" untuk warga perempuan di bawah batas bawah Status Medis
  const isUnder10 =
    currentWarga.jenis_kelamin === "Perempuan" &&
    currentWarga.usia < ambang.statusMedisMinTahun;

  const handleStatusMedisChange = async (newValue: string) => {
    if (isUnder10) return;
    const currentVal = currentWarga.status_medis ?? "Tidak ada";
    if (newValue === currentVal) return;

    setIsUpdatingStatusMedis(true);
    setStatusMedisSuccessMessage(null);
    setStatusMedisErrorMessage(null);

    // §8.3 Mapping "Tidak ada" -> NULL
    const payloadStatusMedis = newValue === "Tidak ada" ? null : newValue;

    try {
      const result = await updateStatusMedisAction(currentWarga.id, {
        status_medis: payloadStatusMedis,
      });

      if (!result.success || !result.data) {
        throw new Error(result.error ?? "Gagal memperbarui status medis.");
      }

      const updated = result.data;
      setCurrentWarga(updated);
      setSelectedStatusMedis(updated.status_medis ?? "Tidak ada");

      // §8.5 Teks status sukses setelah pembaruan berhasil: “Status telah diganti”
      setStatusMedisSuccessMessage("Status telah diganti");

      if (successTimeoutRef.current) {
        clearTimeout(successTimeoutRef.current);
      }
      successTimeoutRef.current = setTimeout(() => {
        setStatusMedisSuccessMessage(null);
      }, 4000);

      if (onWargaUpdated) {
        onWargaUpdated(updated);
      }
    } catch (error) {
      console.error("Error updating status medis:", error);
      setStatusMedisErrorMessage(
        getFriendlyErrorMessage(
          error,
          "Gagal memperbarui status medis.",
          "KonfirmasiIdentitasModal.handleStatusMedisChange",
        ),
      );
      setSelectedStatusMedis(currentWarga.status_medis ?? "Tidak ada");
    } finally {
      setIsUpdatingStatusMedis(false);
    }
  };

  // 21 Canonical Fields master_warga (_Global/02.md §1.1 - §1.21) — ID disembunyikan dari tampilan
  const masterFields: { label: string; value: React.ReactNode; isFullWidth?: boolean }[] = [
    // ID disembunyikan dari tampilan
    {
      label: "NIK",
      value: (
        <span className="inline-flex items-center justify-end gap-1.5 font-mono flex-wrap">
          <span className="tabular-nums tracking-normal whitespace-nowrap">{currentWarga.nik || "-"}</span>
          {currentWarga.is_nik_sementara && <NikSementaraBadge />}
        </span>
      ),
    },
    { label: "Nama", value: currentWarga.nama },
    { label: "Jenis Kelamin", value: formatJenisKelamin(currentWarga.jenis_kelamin) },
    { label: "Tanggal Lahir", value: formatDate(currentWarga.tanggal_lahir) },
    { label: "Usia", value: `${currentWarga.usia} tahun` },
    { label: "Usia Bulan", value: `${currentWarga.usia_bulan} bulan` },
    {
      label: "No. KK",
      value: (
        <span className="font-mono tabular-nums tracking-normal whitespace-nowrap">
          {currentWarga.no_kk || "-"}
        </span>
      ),
    },
    { label: "Status Keluarga", value: currentWarga.status_keluarga },
    { label: "Status Pernikahan", value: currentWarga.status_pernikahan },
    { label: "Nama Pasangan", value: formatValue(currentWarga.nama_pasangan) },
    { label: "Nama Ayah", value: formatValue(currentWarga.nama_ayah) },
    { label: "Nama Ibu", value: formatValue(currentWarga.nama_ibu) },
    { label: "RT/RW", value: currentWarga.rt_rw },
    { label: "Alamat", value: formatValue(currentWarga.alamat) },
    { label: "Domisili", value: currentWarga.domisili || "Warga Asli" },
    { label: "No. HP", value: formatValue(currentWarga.no_hp) },
    {
      label: "Status Medis",
      value: formatValue(isUnder10 ? null : currentWarga.status_medis),
    },
    { label: "Sasaran Individu", value: currentWarga.sasaran_individu },
    {
      label: "Status Keaktifan Warga",
      value: (
        <span
          className={
            currentWarga.status_keaktifan_warga === "Aktif"
              ? "text-green-700 font-bold"
              : "text-red-600 font-bold"
          }
        >
          {currentWarga.status_keaktifan_warga}
        </span>
      ),
    },
    {
      label: "Tanggal Meninggal",
      value: formatDate(currentWarga.tanggal_meninggal),
    },
    { label: "Dibuat Pada", value: formatDateTime(currentWarga.created_at) },
    { label: "Diperbarui Pada", value: formatDateTime(currentWarga.updated_at) },
  ];

  // Header Right: Dropdown Status Medis di pojok kanan atas modal (§8.1)
  const headerRight = isEligibleStatusMedis ? (
    <div className="flex flex-col items-end gap-1 pr-1">
      {/* Tooltip di tengah pop-up card saat hover opsi yang dikunci */}
      {showStatusMedisTooltip && isUnder10 && (
        <div
          role="tooltip"
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-3 sm:top-4 z-50 flex items-center gap-2 max-w-[92%] sm:max-w-none text-center sm:text-left whitespace-normal sm:whitespace-nowrap rounded-xl bg-gray-900/95 px-3.5 py-1.5 text-[11px] sm:text-xs font-medium text-white shadow-xl border border-gray-700/60 backdrop-blur-sm animate-in fade-in zoom-in-95 duration-150"
        >
          <Info className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span>
            {`Status medis dikunci ke 'Tidak ada' untuk warga perempuan berusia di bawah ${ambang.statusMedisMinTahun} tahun.`}
          </span>
        </div>
      )}
      <div
        className={cn(
          "flex items-center gap-2",
          isUnder10 && "cursor-not-allowed",
        )}
        onMouseEnter={() => isUnder10 && setShowStatusMedisTooltip(true)}
        onMouseLeave={() => setShowStatusMedisTooltip(false)}
      >
        <label
          htmlFor="dropdown-status-medis"
          className={cn(
            "text-xs font-semibold text-gray-700 whitespace-nowrap",
            isUnder10 && "cursor-not-allowed",
          )}
        >
          Status Medis:
        </label>
        <div className="relative flex items-center">
          <select
            id="dropdown-status-medis"
            value={isUnder10 ? "Tidak ada" : selectedStatusMedis}
            onChange={(e) => handleStatusMedisChange(e.target.value)}
            disabled={isUpdatingStatusMedis || isUnder10}
            className={cn(
              "h-8 text-xs rounded-lg border border-gray-200 bg-white px-2.5 py-1 pr-7 text-gray-900 font-medium focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500 disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-300 ease-in-out cursor-pointer appearance-none",
              isUnder10 && "bg-gray-100 text-gray-500 cursor-not-allowed pointer-events-none",
            )}
          >
            {/* §8.2 Opsi Status Medis: "Tidak ada", "Ibu Hamil", "Ibu Nifas", "Ibu Menyusui" */}
            <option value="Tidak ada">Tidak ada</option>
            <option value="Ibu Hamil" disabled={isUnder10}>
              Ibu Hamil
            </option>
            <option value="Ibu Nifas" disabled={isUnder10}>
              Ibu Nifas
            </option>
            <option value="Ibu Menyusui" disabled={isUnder10}>
              Ibu Menyusui
            </option>
          </select>
          {/* §8.5 Ikon Panah Dropdown & Indikator Loading Spinner (Conditional Rendering tanpa overlap) */}
          {isUpdatingStatusMedis ? (
            <span className="absolute right-2 pointer-events-none text-green-600 flex items-center">
              <Loader2 className="h-3.5 w-3.5 animate-spin transition-all duration-300 ease-in-out" />
            </span>
          ) : (
            <span
              className={cn(
                "absolute right-2 pointer-events-none text-gray-400 flex items-center",
                isUnder10 && "text-gray-300",
              )}
            >
              <ChevronDown className="h-3.5 w-3.5 transition-all duration-300 ease-in-out" />
            </span>
          )}
        </div>
      </div>
      {/* §8.5 Teks Status Sukses: “Status telah diganti” */}
      {statusMedisSuccessMessage && (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-green-700 animate-in fade-in duration-300">
          <CheckCircle2 className="h-3.5 w-3.5 text-green-600 shrink-0" />
          {statusMedisSuccessMessage}
        </span>
      )}
      {statusMedisErrorMessage && (
        <span className="text-[11px] font-medium text-red-600 animate-in fade-in duration-300">
          {statusMedisErrorMessage}
        </span>
      )}
    </div>
  ) : null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      hideCloseButton={true}
      closeOnBackdropClick={false}
      closeOnEsc={false}
      title={
        <div className="flex items-center gap-2.5 text-gray-900 font-bold text-lg">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-green-50 text-green-600 border border-green-200 shrink-0">
            <UserCheck className="h-5 w-5 stroke-[2]" />
          </div>
          <span>Konfirmasi Identitas</span>
        </div>
      }
      description={
        <span>
          Periksa seluruh data master warga di bawah ini sebelum melanjutkan ke
          pendaftaran antrean.
        </span>
      }
      headerRight={headerRight}
      footer={
        <div className="flex items-center justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isProcessing}
            className="text-xs text-gray-700 hover:text-gray-900 border-gray-200"
          >
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Kembali
          </Button>

          <Button
            type="button"
            disabled={isLocked || isProcessing}
            isLoading={isProcessing}
            loadingLabel="Daftar Warga"
            onClick={() => {
              if (!isLocked && onDaftarWarga) {
                onDaftarWarga(currentWarga);
              }
            }}
            className="bg-green-600 hover:bg-green-700 text-white font-medium text-xs px-5 py-2 rounded-lg flex items-center gap-1.5 shadow-xs disabled:cursor-not-allowed disabled:opacity-50"
          >
            {!isProcessing && <UserPlus2 className="h-4 w-4 stroke-[2]" />}
            <span>Daftar Warga</span>
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 py-1">
        {/* Warning Alert jika status tidak aktif (§7.1) */}
        {isLocked && (
          <div className="flex items-start gap-3 p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <p className="font-semibold">Perhatian: Warga Tidak Dapat Didaftarkan</p>
              <p className="mt-0.5 text-amber-800">
                Warga dengan status keaktifan{" "}
                <strong>{currentWarga.status_keaktifan_warga}</strong> tidak dapat didaftarkan
                ke antrean pelayanan posyandu.
              </p>
            </div>
          </div>
        )}

        {/* Structured Data Table / Grid */}
        <div className="rounded-xl border border-gray-100 bg-gray-50/50 p-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
            {masterFields.map((field, idx) => (
              <div
                key={idx}
                className="flex items-baseline justify-between border-b border-gray-100 pb-2 last:border-0 last:pb-0 gap-3"
              >
                <span className="text-gray-500 font-medium whitespace-nowrap shrink-0 sm:w-36">
                  {field.label}
                </span>
                <span
                  className={cn(
                    "font-semibold text-gray-900 text-right min-w-0 break-words whitespace-normal"
                  )}
                >
                  {field.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
