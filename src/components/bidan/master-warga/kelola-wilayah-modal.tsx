"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import {
  MapPin,
  X,
  Plus,
  Trash2,
  Power,
  RotateCcw,
  ArrowRightLeft,
  AlertTriangle,
  CheckCircle2,
  History,
  Loader2,
  Info,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fetchClient } from "@/lib/fetch-client";
import { dispatchWilayahUpdatedEvent } from "@/hooks/use-wilayah-options";
import {
  formatRwLabel,
  formatRtRw,
  normalizeKodeWilayah,
  sortKodeWilayah,
} from "@/lib/wilayah-config";
import type {
  WilayahManagementOverview,
  WilayahPreviewResult,
  WilayahRwDetail,
  WilayahRtDetail,
} from "@/server/wilayah";

export interface WilayahSyncState {
  isLoading: boolean;
  isOnline: boolean;
  lastSyncTime: string;
}

export interface KelolaWilayahModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onWilayahUpdated?: () => void;
  /** Mode tampilan: "modal" (default) atau "page" untuk halaman submenu penuh. */
  variant?: "modal" | "page";
  /** Pemicu muat ulang data dari luar (mis. tombol sinkronisasi navbar). */
  refreshKey?: number;
  /** Callback status pemuatan/sinkronisasi agar dapat ditampilkan di navbar. */
  onSyncStateChange?: (state: WilayahSyncState) => void;
}

type PendingActionState =
  | {
      tipe: "RW";
      kode_rw: string;
      aksi: "NONAKTIFKAN" | "HAPUS" | "AKTIFKAN";
    }
  | {
      tipe: "RT";
      kode_rw: string;
      kode_rt: string;
      aksi: "NONAKTIFKAN" | "HAPUS" | "AKTIFKAN" | "REASSIGN_WARGA";
    };

const AKSI_BADGE_MAP: Record<string, { label: string; className: string }> = {
  TAMBAH_RW: { label: "Tambah RW", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  TAMBAH_RT: { label: "Tambah RT", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  NONAKTIFKAN_RW: { label: "Nonaktif RW", className: "bg-amber-50 text-amber-800 border-amber-200" },
  NONAKTIFKAN_RT: { label: "Nonaktif RT", className: "bg-amber-50 text-amber-800 border-amber-200" },
  AKTIFKAN_RW: { label: "Aktifkan RW", className: "bg-blue-50 text-blue-700 border-blue-200" },
  AKTIFKAN_RT: { label: "Aktifkan RT", className: "bg-blue-50 text-blue-700 border-blue-200" },
  HAPUS_RW: { label: "Hapus RW", className: "bg-red-50 text-red-700 border-red-200" },
  HAPUS_RT: { label: "Hapus RT", className: "bg-red-50 text-red-700 border-red-200" },
  PINDAH_WARGA_MASSAL: { label: "Pindah Warga", className: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  UBAH_LABEL_RW: { label: "Ubah Label", className: "bg-gray-100 text-gray-700 border-gray-200" },
};

function formatWaktuWib(iso: string): string {
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso)) + " WIB"
    );
  } catch {
    return iso;
  }
}

export function KelolaWilayahModal({
  isOpen,
  onClose,
  onWilayahUpdated,
  variant = "modal",
  refreshKey,
  onSyncStateChange,
}: Readonly<KelolaWilayahModalProps>) {
  const isPage = variant === "page";
  const [isMounted, setIsMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<"kelola" | "riwayat">("kelola");

  const [overview, setOverview] = useState<WilayahManagementOverview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastSyncTime, setLastSyncTime] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const lastRefreshKeyRef = useRef<number | undefined>(refreshKey);

  const [expandedRws, setExpandedRws] = useState<Set<string>>(new Set());

  // Form tambah RW baru
  const [newRwCode, setNewRwCode] = useState("");
  const [newRwLabel, setNewRwLabel] = useState("");
  const [newRwInitialRts, setNewRwInitialRts] = useState("");
  const [isAddingRw, setIsAddingRw] = useState(false);

  // Form tambah RT per RW
  const [addingRtForRw, setAddingRtForRw] = useState<string | null>(null);
  const [newRtCode, setNewRtCode] = useState("");
  const [isSubmittingRt, setIsSubmittingRt] = useState(false);

  // State panel konfirmasi & pratinjau dampak
  const [pendingAction, setPendingAction] = useState<PendingActionState | null>(null);
  const [preview, setPreview] = useState<WilayahPreviewResult | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isExecutingAction, setIsExecutingAction] = useState(false);

  // Opsi pemindahan massal warga (reassign)
  const [enableReassign, setEnableReassign] = useState(false);
  const [targetRw, setTargetRw] = useState("");
  const [targetRt, setTargetRt] = useState("");
  const [onlyActiveWarga, setOnlyActiveWarga] = useState(true);
  const [deactivateSourceAfterReassign, setDeactivateSourceAfterReassign] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen || isPage) return;
    const orig = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = orig;
    };
  }, [isOpen, isPage]);

  const fetchOverview = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetchClient("/api/bidan/master-warga/wilayah", {
        cache: "no-store",
        retries: 1,
        timeoutMs: 12000,
        errorContext: "KelolaWilayahModal.fetchOverview",
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal memuat data wilayah RT/RW.");
      }
      const data = json.data as WilayahManagementOverview;
      setOverview(data);
      setIsOnline(true);
      setLastSyncTime(
        new Date().toLocaleTimeString("id-ID", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      );
      setExpandedRws((prev) => {
        if (prev.size > 0) return prev;
        const first = data.rw_list[0]?.kode_rw;
        return first ? new Set([first]) : new Set();
      });
    } catch (err) {
      setIsOnline(false);
      setLoadError(err instanceof Error ? err.message : "Gagal memuat data wilayah.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setFeedback(null);
      setPendingAction(null);
      setPreview(null);
      void fetchOverview();
    }
  }, [isOpen, fetchOverview]);

  useEffect(() => {
    if (refreshKey === undefined || refreshKey === lastRefreshKeyRef.current) return;
    lastRefreshKeyRef.current = refreshKey;
    if (isOpen) {
      void fetchOverview();
    }
  }, [refreshKey, isOpen, fetchOverview]);

  useEffect(() => {
    onSyncStateChange?.({ isLoading, isOnline, lastSyncTime });
  }, [isLoading, isOnline, lastSyncTime, onSyncStateChange]);

  const targetRwOptions = useMemo(() => {
    if (!overview) return [];
    return overview.rw_list.filter((rw) => {
      if (!rw.is_active) return false;
      if (pendingAction?.tipe === "RW" && rw.kode_rw === pendingAction.kode_rw) return false;
      return true;
    });
  }, [overview, pendingAction]);

  const targetRtOptions = useMemo(() => {
    const rwItem = targetRwOptions.find((r) => r.kode_rw === targetRw);
    if (!rwItem) return [];
    return rwItem.daftar_rt.filter((rt) => {
      if (!rt.is_active) return false;
      if (
        pendingAction?.tipe === "RT" &&
        rt.kode_rw === pendingAction.kode_rw &&
        rt.kode_rt === pendingAction.kode_rt
      ) {
        return false;
      }
      return true;
    });
  }, [targetRwOptions, targetRw, pendingAction]);

  const loadPreview = useCallback(
    async (
      action: PendingActionState,
      opts?: { keRtRw?: string; hanyaAktif?: boolean },
    ) => {
      setIsLoadingPreview(true);
      try {
        const res = await fetchClient("/api/bidan/master-warga/wilayah/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tipe: action.tipe,
            kode_rw: action.kode_rw,
            ...(action.tipe === "RT" ? { kode_rt: action.kode_rt } : {}),
            aksi: action.aksi,
            ...(opts?.keRtRw ? { ke_rt_rw: opts.keRtRw } : {}),
            hanya_warga_aktif: opts?.hanyaAktif ?? true,
          }),
          errorContext: "KelolaWilayahModal.preview",
        });
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || "Gagal memuat pratinjau dampak.");
        }
        setPreview(json.data as WilayahPreviewResult);
      } catch (err) {
        setFeedback({
          type: "error",
          text: err instanceof Error ? err.message : "Gagal memuat pratinjau dampak.",
        });
      } finally {
        setIsLoadingPreview(false);
      }
    },
    [],
  );

  const openActionPreview = (action: PendingActionState) => {
    setFeedback(null);
    setPendingAction(action);
    const defaultReassign = action.aksi === "REASSIGN_WARGA";
    setEnableReassign(defaultReassign);
    setOnlyActiveWarga(true);
    setDeactivateSourceAfterReassign(false);
    setTargetRw("");
    setTargetRt("");
    void loadPreview(action, { hanyaAktif: true });
  };

  const selectedReassignPair = useMemo(() => {
    const rwNorm = normalizeKodeWilayah(targetRw);
    const rtNorm = normalizeKodeWilayah(targetRt);
    if (!rwNorm || !rtNorm) return "";
    return formatRtRw(rtNorm, rwNorm);
  }, [targetRw, targetRt]);

  useEffect(() => {
    if (!pendingAction) return;
    if (!enableReassign && pendingAction.aksi !== "REASSIGN_WARGA") return;
    if (selectedReassignPair) {
      void loadPreview(pendingAction, {
        keRtRw: selectedReassignPair,
        hanyaAktif: onlyActiveWarga,
      });
    }
  }, [pendingAction, enableReassign, selectedReassignPair, onlyActiveWarga, loadPreview]);

  const handleToggleExpandRw = (kodeRw: string) => {
    setExpandedRws((prev) => {
      const next = new Set(prev);
      if (next.has(kodeRw)) next.delete(kodeRw);
      else next.add(kodeRw);
      return next;
    });
  };

  const handleAddRw = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const normRw = normalizeKodeWilayah(newRwCode);
    if (!normRw) {
      setFeedback({ type: "error", text: "Kode RW wajib berupa angka 01–99." });
      return;
    }
    const parsedInitialRts = newRwInitialRts
      .split(",")
      .map((s) => normalizeKodeWilayah(s))
      .filter((v): v is string => Boolean(v));

    setIsAddingRw(true);
    try {
      const res = await fetchClient("/api/bidan/master-warga/wilayah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipe: "RW",
          kode_rw: normRw,
          ...(newRwLabel.trim() ? { label: newRwLabel.trim() } : {}),
          ...(parsedInitialRts.length > 0
            ? { rt_awal: sortKodeWilayah(parsedInitialRts) }
            : {}),
        }),
        errorContext: "KelolaWilayahModal.addRw",
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal menambah RW baru.");
      }
      setNewRwCode("");
      setNewRwLabel("");
      setNewRwInitialRts("");
      setExpandedRws((prev) => new Set(prev).add(normRw));
      setFeedback({ type: "success", text: json.data?.message || `RW ${normRw} ditambahkan.` });
      await fetchOverview();
      dispatchWilayahUpdatedEvent();
      onWilayahUpdated?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menambah RW baru.",
      });
    } finally {
      setIsAddingRw(false);
    }
  };

  const handleAddRt = async (kodeRw: string) => {
    setFeedback(null);
    const normRt = normalizeKodeWilayah(newRtCode);
    if (!normRt) {
      setFeedback({ type: "error", text: "Kode RT wajib berupa angka 01–99." });
      return;
    }
    setIsSubmittingRt(true);
    try {
      const res = await fetchClient("/api/bidan/master-warga/wilayah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipe: "RT",
          kode_rw: kodeRw,
          kode_rt: normRt,
        }),
        errorContext: "KelolaWilayahModal.addRt",
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal menambah RT baru.");
      }
      setNewRtCode("");
      setAddingRtForRw(null);
      setExpandedRws((prev) => new Set(prev).add(kodeRw));
      setFeedback({
        type: "success",
        text: json.data?.message || `RT ${normRt}/RW ${kodeRw} ditambahkan.`,
      });
      await fetchOverview();
      dispatchWilayahUpdatedEvent();
      onWilayahUpdated?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menambah RT baru.",
      });
    } finally {
      setIsSubmittingRt(false);
    }
  };

  const handleConfirmPendingAction = async () => {
    if (!pendingAction) return;
    setFeedback(null);

    if (
      (pendingAction.aksi === "REASSIGN_WARGA" || enableReassign) &&
      !selectedReassignPair
    ) {
      setFeedback({
        type: "error",
        text: "Pilih RW dan RT tujuan pemindahan warga terlebih dahulu.",
      });
      return;
    }

    setIsExecutingAction(true);
    try {
      let res: Response;
      if (pendingAction.aksi === "HAPUS") {
        res = await fetchClient("/api/bidan/master-warga/wilayah", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tipe: pendingAction.tipe,
            kode_rw: pendingAction.kode_rw,
            ...(pendingAction.tipe === "RT" ? { kode_rt: pendingAction.kode_rt } : {}),
            ...(enableReassign && selectedReassignPair
              ? {
                  reassign_ke_rt_rw: selectedReassignPair,
                  hanya_warga_aktif: onlyActiveWarga,
                }
              : {}),
          }),
          errorContext: "KelolaWilayahModal.delete",
        });
      } else if (pendingAction.aksi === "REASSIGN_WARGA") {
        res = await fetchClient("/api/bidan/master-warga/wilayah", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            aksi: "REASSIGN_WARGA",
            dari_rt_rw: formatRtRw(pendingAction.kode_rt, pendingAction.kode_rw),
            ke_rt_rw: selectedReassignPair,
            hanya_warga_aktif: onlyActiveWarga,
            nonaktifkan_asal: deactivateSourceAfterReassign,
          }),
          errorContext: "KelolaWilayahModal.reassign",
        });
      } else {
        res = await fetchClient("/api/bidan/master-warga/wilayah", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            aksi: "SET_STATUS",
            tipe: pendingAction.tipe,
            kode_rw: pendingAction.kode_rw,
            ...(pendingAction.tipe === "RT" ? { kode_rt: pendingAction.kode_rt } : {}),
            is_active: pendingAction.aksi === "AKTIFKAN",
            ...(pendingAction.aksi === "NONAKTIFKAN" &&
            enableReassign &&
            selectedReassignPair
              ? {
                  reassign_ke_rt_rw: selectedReassignPair,
                  hanya_warga_aktif: onlyActiveWarga,
                }
              : {}),
          }),
          errorContext: "KelolaWilayahModal.setStatus",
        });
      }

      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal memproses perubahan wilayah.");
      }

      setFeedback({ type: "success", text: json.data?.message || "Perubahan wilayah tersimpan." });
      setPendingAction(null);
      setPreview(null);
      await fetchOverview();
      dispatchWilayahUpdatedEvent();
      onWilayahUpdated?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal memproses perubahan wilayah.",
      });
    } finally {
      setIsExecutingAction(false);
    }
  };

  if (!isOpen) return null;
  if (!isPage && !isMounted) return null;

  const totalRwAktif = overview?.rw_list.filter((r) => r.is_active).length ?? 0;
  const totalRtAktif =
    overview?.rw_list.reduce(
      (acc, r) => acc + r.daftar_rt.filter((rt) => rt.is_active).length,
      0,
    ) ?? 0;

  const contentCard = (
    <div
      className={cn(
        "flex w-full flex-col overflow-hidden rounded-2xl bg-white",
        isPage
          ? "border border-gray-100/90 shadow-sm"
          : "relative z-10 max-h-[92vh] max-w-4xl border border-gray-200 shadow-2xl",
      )}
    >
      {/* ── Header (hanya mode modal) ── */}
      {!isPage && (
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-700 border border-green-100">
              <MapPin className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="kelola-wilayah-modal-title"
                className="text-base sm:text-lg font-bold text-gray-900"
              >
                Kelola RT/RW
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                {totalRwAktif} RW aktif • {totalRtAktif} RT aktif — data historis & laporan lama selalu terlindungi
              </p>
            </div>
          </div>

          <button
            type="button"
            id="btn-tutup-kelola-wilayah"
            onClick={() => onClose?.()}
            aria-label="Tutup modal Kelola RT/RW"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ── Tabs ── */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50/70 px-4 py-2.5 sm:px-6",
        )}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            id="tab-wilayah-kelola"
            onClick={() => setActiveTab("kelola")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              activeTab === "kelola"
                ? "bg-white text-green-700 border border-green-200 shadow-xs"
                : "text-gray-600 hover:text-gray-900",
            )}
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>Daftar &amp; Kelola</span>
          </button>
          <button
            type="button"
            id="tab-wilayah-riwayat"
            onClick={() => setActiveTab("riwayat")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              activeTab === "riwayat"
                ? "bg-white text-green-700 border border-green-200 shadow-xs"
                : "text-gray-600 hover:text-gray-900",
            )}
          >
            <History className="h-3.5 w-3.5" />
            <span>Riwayat Perubahan</span>
            {overview && overview.riwayat.length > 0 && (
              <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-600">
                {overview.riwayat.length}
              </span>
            )}
          </button>
        </div>

        {isPage && (
          <p className="text-[11px] font-medium text-gray-500">
            <span className="font-semibold text-emerald-700">{totalRwAktif} RW aktif</span>
            {" • "}
            <span className="font-semibold text-emerald-700">{totalRtAktif} RT aktif</span>
            <span className="hidden md:inline">
              {" — data historis & laporan lama selalu terlindungi"}
            </span>
          </p>
        )}
      </div>

      {/* ── Content ── */}
      <div
        className={cn(
          "px-4 py-4 sm:px-6 space-y-4",
          !isPage && "flex-1 overflow-y-auto",
        )}
      >
          {/* Feedback alert */}
          {feedback && (
            <div
              className={cn(
                "flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs",
                feedback.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-red-200 bg-red-50 text-red-800",
              )}
            >
              {feedback.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
              )}
              <span className="flex-1">{feedback.text}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-current/70 hover:text-current"
                aria-label="Tutup pesan"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {overview?.menggunakan_default_fallback && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Tabel master wilayah belum diterapkan pada database aktif ini. Daftar ditampilkan dalam mode baca sementara. Jalankan migrasi SQL aditif untuk mengaktifkan penambahan/perubahan RT &amp; RW.
              </span>
            </div>
          )}

          {loadError && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <span>{loadError}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => void fetchOverview()}>
                Coba Lagi
              </Button>
            </div>
          )}

          {isLoading && !overview ? (
            <div className="flex items-center justify-center py-12 text-xs text-gray-500 gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-green-600" />
              <span>Memuat data wilayah RT/RW...</span>
            </div>
          ) : activeTab === "kelola" ? (
            <>
              {/* ── Form Tambah RW Baru ── */}
              <form
                onSubmit={handleAddRw}
                className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5 space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-gray-800">
                  <Plus className="h-4 w-4 text-green-600" />
                  <span>Tambah RW Baru</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="input-tambah-rw-kode"
                      className="block text-[11px] font-medium text-gray-600 mb-1"
                    >
                      Nomor RW (01–99)
                    </label>
                    <input
                      id="input-tambah-rw-kode"
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      value={newRwCode}
                      onChange={(e) => setNewRwCode(e.target.value.replace(/\D/g, "").slice(0, 2))}
                      placeholder="Contoh: 06"
                      className="h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-xs focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="input-tambah-rw-label"
                      className="block text-[11px] font-medium text-gray-600 mb-1"
                    >
                      Label (Opsional)
                    </label>
                    <input
                      id="input-tambah-rw-label"
                      type="text"
                      maxLength={30}
                      value={newRwLabel}
                      onChange={(e) => setNewRwLabel(e.target.value)}
                      placeholder="Otomatis: RW XX"
                      className="h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-xs focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label
                      htmlFor="input-tambah-rw-rt-awal"
                      className="block text-[11px] font-medium text-gray-600 mb-1"
                    >
                      RT Awal (Pisahkan koma)
                    </label>
                    <input
                      id="input-tambah-rw-rt-awal"
                      type="text"
                      value={newRwInitialRts}
                      onChange={(e) => setNewRwInitialRts(e.target.value)}
                      placeholder="Contoh: 01, 02, 03"
                      className="h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-xs focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-end">
                    <Button
                      type="submit"
                      id="btn-submit-tambah-rw"
                      size="sm"
                      disabled={isAddingRw || Boolean(overview?.menggunakan_default_fallback)}
                      className="h-9 w-full text-xs"
                    >
                      {isAddingRw ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5 mr-1" />
                          Tambah
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </form>

              {/* ── Panel Pratinjau Dampak & Konfirmasi ── */}
              {pendingAction && (
                <div
                  id="panel-preview-wilayah"
                  className="rounded-xl border-2 border-amber-300 bg-amber-50/70 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-950">
                      <ShieldCheck className="h-4 w-4 text-amber-700 shrink-0" />
                      <span>
                        Pratinjau Dampak:{" "}
                        {pendingAction.tipe === "RW"
                          ? formatRwLabel(pendingAction.kode_rw)
                          : `RT ${pendingAction.kode_rt}/RW ${pendingAction.kode_rw}`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingAction(null);
                        setPreview(null);
                      }}
                      className="text-amber-700 hover:text-amber-950"
                      aria-label="Batalkan pratinjau"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {isLoadingPreview && !preview ? (
                    <div className="flex items-center gap-2 text-xs text-amber-800 py-2">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Menghitung dampak data lintas tabel...</span>
                    </div>
                  ) : preview ? (
                    <>
                      <p className="text-xs text-amber-900 leading-relaxed">
                        {preview.alasan_mode}
                      </p>

                      {/* Mode Eksekusi Badge */}
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold border",
                            preview.mode_eksekusi === "HARD_DELETE"
                              ? "bg-red-100 text-red-800 border-red-300"
                              : preview.mode_eksekusi === "SOFT_DELETE"
                                ? "bg-amber-100 text-amber-900 border-amber-300"
                                : preview.mode_eksekusi === "REACTIVATE"
                                  ? "bg-blue-100 text-blue-800 border-blue-300"
                                  : "bg-indigo-100 text-indigo-800 border-indigo-300",
                          )}
                        >
                          {preview.mode_eksekusi === "HARD_DELETE"
                            ? "Hapus Permanen (0 Referensi)"
                            : preview.mode_eksekusi === "SOFT_DELETE"
                              ? "Nonaktifkan Aman (Soft-Delete)"
                              : preview.mode_eksekusi === "REACTIVATE"
                                ? "Aktifkan Kembali"
                                : "Pindah Massal Warga"}
                        </span>
                        <span className="text-[11px] font-medium text-gray-700">
                          Total Referensi: <strong>{preview.referensi.total_referensi}</strong>
                        </span>
                      </div>

                      {/* Grid 6 Tabel Referensi */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                        {[
                          { label: "Warga Aktif", val: preview.referensi.master_warga_aktif },
                          { label: "Warga Nonaktif", val: preview.referensi.master_warga_nonaktif },
                          { label: "Kader", val: preview.referensi.kader },
                          { label: "Bidan", val: preview.referensi.bidan },
                          { label: "Jadwal", val: preview.referensi.jadwal_posyandu },
                          {
                            label: "Arsip/Riwayat",
                            val:
                              preview.referensi.riwayat_pendaftaran +
                              preview.referensi.snapshot_sasaran_bulanan,
                          },
                        ].map((item) => (
                          <div
                            key={item.label}
                            className="rounded-lg bg-white border border-amber-200/80 px-2.5 py-1.5 text-center"
                          >
                            <div className="text-[10px] font-medium text-gray-500">
                              {item.label}
                            </div>
                            <div className="text-sm font-bold text-gray-900 tabular-nums">
                              {item.val}
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Opsi Reassign Massal Warga */}
                      {(pendingAction.aksi === "REASSIGN_WARGA" ||
                        ((pendingAction.aksi === "NONAKTIFKAN" ||
                          pendingAction.aksi === "HAPUS") &&
                          preview.referensi.master_warga > 0)) && (
                        <div className="rounded-lg bg-white border border-amber-200 p-3 space-y-2.5">
                          {pendingAction.aksi !== "REASSIGN_WARGA" && (
                            <label className="flex items-center gap-2 text-xs font-semibold text-gray-800 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={enableReassign}
                                onChange={(e) => setEnableReassign(e.target.checked)}
                                className="rounded border-gray-300 text-green-600 focus:ring-green-500"
                              />
                              <span>
                                Pindahkan warga ke RT/RW tujuan sekaligus (opsional)
                              </span>
                            </label>
                          )}

                          {(enableReassign || pendingAction.aksi === "REASSIGN_WARGA") && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-medium text-gray-600 mb-1">
                                  RW Tujuan
                                </label>
                                <select
                                  id="select-reassign-rw"
                                  value={targetRw}
                                  onChange={(e) => {
                                    setTargetRw(e.target.value);
                                    setTargetRt("");
                                  }}
                                  className="h-9 w-full rounded-lg border border-gray-300 bg-white px-2.5 text-xs focus:border-green-500 focus:outline-none"
                                >
                                  <option value="">-- Pilih RW Tujuan --</option>
                                  {targetRwOptions.map((rw) => (
                                    <option key={rw.kode_rw} value={rw.kode_rw}>
                                      {rw.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-gray-600 mb-1">
                                  RT Tujuan
                                </label>
                                <select
                                  id="select-reassign-rt"
                                  value={targetRt}
                                  disabled={!targetRw}
                                  onChange={(e) => setTargetRt(e.target.value)}
                                  className="h-9 w-full rounded-lg border border-gray-300 bg-white px-2.5 text-xs focus:border-green-500 focus:outline-none disabled:bg-gray-100"
                                >
                                  <option value="">-- Pilih RT Tujuan --</option>
                                  {targetRtOptions.map((rt) => (
                                    <option key={rt.rt_rw} value={rt.kode_rt}>
                                      RT {rt.kode_rt} ({rt.rt_rw})
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <label className="flex items-center gap-2 text-[11px] text-gray-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={onlyActiveWarga}
                                  onChange={(e) => setOnlyActiveWarga(e.target.checked)}
                                  className="rounded border-gray-300 text-green-600 focus:ring-green-500"
                                />
                                <span>Hanya pindahkan warga berstatus Aktif</span>
                              </label>
                              {pendingAction.aksi === "REASSIGN_WARGA" && (
                                <label className="flex items-center gap-2 text-[11px] text-gray-700 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={deactivateSourceAfterReassign}
                                    onChange={(e) =>
                                      setDeactivateSourceAfterReassign(e.target.checked)
                                    }
                                    className="rounded border-gray-300 text-green-600 focus:ring-green-500"
                                  />
                                  <span>Nonaktifkan RT asal setelah pemindahan</span>
                                </label>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {preview.peringatan.length > 0 && (
                        <ul className="space-y-1 text-[11px] text-amber-900 list-disc pl-4">
                          {preview.peringatan.map((w, idx) => (
                            <li key={idx}>{w}</li>
                          ))}
                        </ul>
                      )}

                      {preview.sampel_warga.length > 0 && (
                        <div className="text-[11px] text-gray-700">
                          <span className="font-semibold">Contoh warga terdampak: </span>
                          {preview.sampel_warga.map((w) => w.nama).join(", ")}
                          {preview.referensi.master_warga > preview.sampel_warga.length
                            ? ` dan lainnya`
                            : ""}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setPendingAction(null);
                            setPreview(null);
                          }}
                          disabled={isExecutingAction}
                        >
                          Batal
                        </Button>
                        <Button
                          type="button"
                          id="btn-konfirmasi-aksi-wilayah"
                          size="sm"
                          disabled={isExecutingAction || isLoadingPreview}
                          onClick={() => void handleConfirmPendingAction()}
                          className={cn(
                            preview.mode_eksekusi === "HARD_DELETE"
                              ? "bg-red-600 hover:bg-red-700 text-white"
                              : "bg-green-600 hover:bg-green-700 text-white",
                          )}
                        >
                          {isExecutingAction ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                              Memproses...
                            </>
                          ) : preview.mode_eksekusi === "HARD_DELETE" ? (
                            "Ya, Hapus Permanen"
                          ) : preview.mode_eksekusi === "SOFT_DELETE" ? (
                            "Ya, Nonaktifkan"
                          ) : preview.mode_eksekusi === "REACTIVATE" ? (
                            "Ya, Aktifkan Kembali"
                          ) : (
                            "Ya, Pindahkan Warga"
                          )}
                        </Button>
                      </div>
                    </>
                  ) : null}
                </div>
              )}

              {/* ── Daftar RW & RT ── */}
              <div className="space-y-2.5">
                {(overview?.rw_list ?? []).map((rw: WilayahRwDetail) => {
                  const isExpanded = expandedRws.has(rw.kode_rw);
                  return (
                    <div
                      key={rw.kode_rw}
                      className={cn(
                        "rounded-xl border transition-colors",
                        rw.is_active
                          ? "border-gray-200 bg-white"
                          : "border-dashed border-gray-300 bg-gray-50/70",
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                        <button
                          type="button"
                          onClick={() => handleToggleExpandRw(rw.kode_rw)}
                          className="flex items-center gap-2 text-left min-w-0 flex-1"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-gray-500 shrink-0" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-gray-500 shrink-0" />
                          )}
                          <span className="text-sm font-bold text-gray-900">{rw.label}</span>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-semibold border",
                              rw.is_active
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-gray-200 text-gray-600 border-gray-300",
                            )}
                          >
                            {rw.is_active ? "Aktif" : "Nonaktif"}
                          </span>
                          <span className="text-[11px] text-gray-500 hidden sm:inline">
                            {rw.daftar_rt.length} RT • {rw.referensi.master_warga} warga •{" "}
                            {rw.referensi.total_referensi} ref
                          </span>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {rw.is_active && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={Boolean(overview?.menggunakan_default_fallback)}
                              onClick={() => {
                                setAddingRtForRw(addingRtForRw === rw.kode_rw ? null : rw.kode_rw);
                                setNewRtCode("");
                                setExpandedRws((prev) => new Set(prev).add(rw.kode_rw));
                              }}
                              className="h-7 px-2 text-[11px]"
                            >
                              <Plus className="h-3 w-3 mr-1" />
                              RT
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={Boolean(overview?.menggunakan_default_fallback)}
                            onClick={() =>
                              openActionPreview({
                                tipe: "RW",
                                kode_rw: rw.kode_rw,
                                aksi: rw.is_active ? "NONAKTIFKAN" : "AKTIFKAN",
                              })
                            }
                            className="h-7 px-2 text-[11px]"
                            title={rw.is_active ? "Nonaktifkan RW" : "Aktifkan kembali RW"}
                          >
                            {rw.is_active ? (
                              <Power className="h-3 w-3 text-amber-600" />
                            ) : (
                              <RotateCcw className="h-3 w-3 text-blue-600" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={Boolean(overview?.menggunakan_default_fallback)}
                            onClick={() =>
                              openActionPreview({
                                tipe: "RW",
                                kode_rw: rw.kode_rw,
                                aksi: "HAPUS",
                              })
                            }
                            className="h-7 px-2 text-[11px] hover:border-red-300 hover:text-red-700"
                            title="Hapus aman (hapus permanen bila 0 referensi, selain itu nonaktifkan)"
                          >
                            <Trash2 className="h-3 w-3 text-red-500" />
                          </Button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="border-t border-gray-100 px-3.5 py-3 space-y-2.5 bg-gray-50/40 rounded-b-xl">
                          {addingRtForRw === rw.kode_rw && (
                            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white border border-green-200 p-2.5">
                              <span className="text-xs font-medium text-gray-700">
                                Tambah RT di {rw.label}:
                              </span>
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={2}
                                value={newRtCode}
                                onChange={(e) =>
                                  setNewRtCode(e.target.value.replace(/\D/g, "").slice(0, 2))
                                }
                                placeholder="01–99"
                                className="h-8 w-20 rounded-lg border border-gray-300 px-2.5 text-xs focus:border-green-500 focus:outline-none"
                              />
                              <Button
                                type="button"
                                size="sm"
                                className="h-8 text-xs"
                                disabled={isSubmittingRt}
                                onClick={() => void handleAddRt(rw.kode_rw)}
                              >
                                {isSubmittingRt ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  "Simpan RT"
                                )}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs"
                                onClick={() => setAddingRtForRw(null)}
                              >
                                Batal
                              </Button>
                            </div>
                          )}

                          {rw.daftar_rt.length === 0 ? (
                            <p className="text-xs text-gray-500 italic py-1">
                              Belum ada RT terdaftar di {rw.label}.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {rw.daftar_rt.map((rt: WilayahRtDetail) => (
                                <div
                                  key={rt.rt_rw}
                                  className={cn(
                                    "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2",
                                    rt.is_active
                                      ? "bg-white border-gray-200"
                                      : "bg-gray-100/80 border-dashed border-gray-300",
                                  )}
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-bold text-gray-900">
                                        RT {rt.kode_rt}
                                      </span>
                                      <span className="text-[10px] font-mono text-gray-500">
                                        ({rt.rt_rw})
                                      </span>
                                      {!rt.is_active && (
                                        <span className="text-[9px] font-semibold text-gray-600 bg-gray-200 px-1.5 py-0.5 rounded">
                                          Nonaktif
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-gray-500 mt-0.5">
                                      {rt.referensi.master_warga} warga •{" "}
                                      {rt.referensi.total_referensi} ref
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    {rt.referensi.master_warga > 0 && (
                                      <button
                                        type="button"
                                        disabled={Boolean(overview?.menggunakan_default_fallback)}
                                        onClick={() =>
                                          openActionPreview({
                                            tipe: "RT",
                                            kode_rw: rt.kode_rw,
                                            kode_rt: rt.kode_rt,
                                            aksi: "REASSIGN_WARGA",
                                          })
                                        }
                                        className="flex h-6 w-6 items-center justify-center rounded border border-gray-200 text-indigo-600 hover:bg-indigo-50"
                                        title="Pindahkan warga ke RT/RW lain"
                                      >
                                        <ArrowRightLeft className="h-3 w-3" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={Boolean(overview?.menggunakan_default_fallback)}
                                      onClick={() =>
                                        openActionPreview({
                                          tipe: "RT",
                                          kode_rw: rt.kode_rw,
                                          kode_rt: rt.kode_rt,
                                          aksi: rt.is_active ? "NONAKTIFKAN" : "AKTIFKAN",
                                        })
                                      }
                                      className="flex h-6 w-6 items-center justify-center rounded border border-gray-200 hover:bg-gray-100"
                                      title={rt.is_active ? "Nonaktifkan RT" : "Aktifkan kembali RT"}
                                    >
                                      {rt.is_active ? (
                                        <Power className="h-3 w-3 text-amber-600" />
                                      ) : (
                                        <RotateCcw className="h-3 w-3 text-blue-600" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={Boolean(overview?.menggunakan_default_fallback)}
                                      onClick={() =>
                                        openActionPreview({
                                          tipe: "RT",
                                          kode_rw: rt.kode_rw,
                                          kode_rt: rt.kode_rt,
                                          aksi: "HAPUS",
                                        })
                                      }
                                      className="flex h-6 w-6 items-center justify-center rounded border border-gray-200 text-red-500 hover:bg-red-50"
                                      title="Hapus aman RT"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            /* ── Tab Riwayat Perubahan ── */
            <div className="space-y-2">
              {!overview || overview.riwayat.length === 0 ? (
                <div className="py-10 text-center text-xs text-gray-500">
                  Belum ada riwayat perubahan RT/RW.
                </div>
              ) : (
                overview.riwayat.map((log) => {
                  const badge = AKSI_BADGE_MAP[log.aksi] ?? {
                    label: log.aksi,
                    className: "bg-gray-100 text-gray-700 border-gray-200",
                  };
                  return (
                    <div
                      key={log.id}
                      className="rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                              badge.className,
                            )}
                          >
                            {badge.label}
                          </span>
                          <span className="text-xs font-mono font-semibold text-gray-800">
                            {log.target_tipe === "RW" ? `RW ${log.target_kode}` : log.target_kode}
                          </span>
                        </div>
                        <span className="text-[11px] text-gray-400">
                          {formatWaktuWib(log.diperbarui_pada)}
                        </span>
                      </div>
                      <p className="text-xs text-gray-700">{log.ringkasan_perubahan}</p>
                      <p className="text-[10px] text-gray-500">
                        Oleh: {log.nama_aktor_snapshot} ({log.diubah_oleh_modul})
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

      {/* ── Footer (hanya mode modal) ── */}
      {!isPage && (
        <div className="flex items-center justify-end border-t border-gray-100 bg-gray-50/70 px-4 py-3 sm:px-6">
          <Button type="button" variant="outline" size="sm" onClick={() => onClose?.()}>
            Tutup
          </Button>
        </div>
      )}
    </div>
  );

  if (isPage) {
    return contentCard;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="kelola-wilayah-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4"
    >
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity"
        aria-hidden="true"
        onClick={() => onClose?.()}
      />
      {contentCard}
    </div>,
    document.body,
  );
}
