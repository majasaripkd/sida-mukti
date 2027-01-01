"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Baby,
  CheckCircle2,
  ChevronDown,
  Clock,
  Filter,
  HeartHandshake,
  HeartPulse,
  History,
  Home,
  Loader2,
  Lock,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Undo2,
  User,
  Users,
} from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import { Button } from "@/components/ui/button";
import { CenteredFilterSelect } from "@/components/ui/centered-filter-select";
import { Modal } from "@/components/ui/modal";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import { cn } from "@/lib/utils";
import {
  fetchClient,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";
import {
  CROSS_FORM_UPPER_BOUND_CODES,
  LABEL_KELOMPOK_FORM,
  URUTAN_STATUS_USIA,
  applyBatasAtasDraft,
  cloneAturanStatusUsia,
  cloneDefaultAturanStatusUsia,
  detectPerubahanLintasForm,
  formatAturanChangesSummary,
  formatRentangUsia,
  getAmbangUsia,
  getBatasAtasAllowedRange,
  validateAturanStatusUsia,
  type AturanStatusUsiaItem,
  type KodeStatusUsia,
} from "@/lib/status-usia-config";
import type {
  RiwayatAturanStatusUsiaItem,
  StatusKunciAntreanAktif,
  StatusUsiaCounts,
  StatusUsiaOverview,
  StatusUsiaPreviewResult,
} from "@/server/status-usia";
import { DOMISILI_FILTER_OPTIONS } from "./area-pengelolaan";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import {
  buildRtFilterOptions,
  buildRwFilterOptions,
} from "@/lib/wilayah-config";
import { PanduanStatusUsia } from "./panduan-status-usia";

type GroupFilter = "ALL" | "BULAN_K2" | "TAHUN_K2" | "TAHUN_K3";

const GROUP_FILTER_OPTIONS: ReadonlyArray<{
  value: GroupFilter;
  label: string;
}> = [
  { value: "ALL", label: "Semua (7)" },
  { value: "BULAN_K2", label: "Bulan — K2 (Bayi, Balita, Apras)" },
  { value: "TAHUN_K2", label: "Tahun — K2 (Anak, Remaja)" },
  { value: "TAHUN_K3", label: "Tahun — K3 (Dewasa, Lansia)" },
];

const GROUP_SELECT_STYLE: React.CSSProperties = {
  fontFamily: "var(--font-roboto), Roboto, sans-serif",
  fontSize: "12px",
};

const GROUP_OPTION_STYLE: React.CSSProperties = {
  fontFamily: "var(--font-roboto), Roboto, sans-serif",
  fontSize: "12px",
  textAlign: "center",
};

const KATEGORI_ICON: Record<
  KodeStatusUsia,
  React.ComponentType<{ className?: string }>
> = {
  Bayi: Baby,
  Balita: Sparkles,
  Apras: Smile,
  Anak: Smile,
  Remaja: Users,
  Dewasa: User,
  Lansia: HeartHandshake,
};

const NEUTRAL_ICON_BOX = "bg-slate-50 text-slate-600 border-slate-200";

const UNIT_BADGE_STYLE = {
  bulan: "bg-slate-100 text-slate-700 border-slate-200",
  tahun: "bg-white text-slate-600 border-slate-300",
} as const;

const POLLING_STATUS_USIA_MS = 20_000;

function formatWibDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    const tanggal = d.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    const jam = d.toLocaleTimeString("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
    });
    return `${tanggal}, ${jam} WIB`;
  } catch {
    return iso;
  }
}

function formatWibClock(): string {
  return new Date().toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatDeltaBadge(delta: number): string {
  if (delta > 0) return `+${delta}`;
  if (delta < 0) return `${delta}`;
  return "0";
}

function matchesGroupFilter(
  rule: AturanStatusUsiaItem,
  filter: GroupFilter,
): boolean {
  if (filter === "ALL") return true;
  if (filter === "BULAN_K2") return rule.kelompok_form === "K2_BAYI_BALITA_APRAS";
  if (filter === "TAHUN_K2") return rule.kelompok_form === "K2_ANAK_REMAJA";
  return rule.kelompok_form === "K3_DEWASA_LANSIA";
}

function serializeRulesForPayload(rules: readonly AturanStatusUsiaItem[]) {
  return rules.map((r) => ({
    kode: r.kode,
    batas_bawah: r.batas_bawah,
    batas_atas: r.batas_atas,
  }));
}

interface StatusUsiaContainerProps {
  initialOverview: StatusUsiaOverview;
  title?: string;
}

export function StatusUsiaContainer({
  initialOverview,
  title = "Aturan Status Usia",
}: StatusUsiaContainerProps) {
  // ── Core State ──
  const [savedRules, setSavedRules] = useState<AturanStatusUsiaItem[]>(() =>
    cloneAturanStatusUsia(initialOverview.aturan),
  );
  const [draftRules, setDraftRules] = useState<AturanStatusUsiaItem[]>(() =>
    cloneAturanStatusUsia(initialOverview.aturan),
  );
  // Menyimpan nilai teks sementara input Batas Atas agar pengguna bisa mengosongkan kolom dengan Backspace saat mengetik ulang
  const [rawBatasAtas, setRawBatasAtas] = useState<
    Partial<Record<KodeStatusUsia, string>>
  >({});
  const [usingDefaultFallback, setUsingDefaultFallback] = useState<boolean>(
    initialOverview.menggunakan_default_fallback,
  );
  const [statusKunci, setStatusKunci] = useState<StatusKunciAntreanAktif>(
    initialOverview.status_kunci,
  );
  const [baselineCounts, setBaselineCounts] = useState<StatusUsiaCounts>(
    initialOverview.jumlah_warga_saat_ini,
  );
  const [baselineTotalAktif, setBaselineTotalAktif] = useState<number>(
    initialOverview.total_warga_aktif,
  );
  const [baselineStatusMedis, setBaselineStatusMedis] = useState<number>(
    initialOverview.total_status_medis_dikecualikan,
  );
  const [riwayat, setRiwayat] = useState<RiwayatAturanStatusUsiaItem[]>(
    initialOverview.riwayat,
  );

  // ── UI Filters ──
  const { wilayah: wilayahOptions } = useWilayahOptions();
  const [activeGroup, setActiveGroup] = useState<GroupFilter>("ALL");
  const [previewRw, setPreviewRw] = useState<string>("");
  const [previewRt, setPreviewRt] = useState<string>("");
  const [previewDomisili, setPreviewDomisili] = useState<string>("Semua Domisili");

  // ── Preview & Save States ──
  const [previewData, setPreviewData] = useState<StatusUsiaPreviewResult | null>(
    null,
  );
  const [isPreviewLoading, setIsPreviewLoading] = useState<boolean>(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [confirmStep, setConfirmStep] = useState<0 | 1 | 2>(0);
  const [crossFormAck, setCrossFormAck] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // ── Sync States ──
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");

  const overviewAbortRef = useRef<AbortController | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);
  const savedRulesRef = useRef<AturanStatusUsiaItem[]>(savedRules);
  const hasDirtyChangesRef = useRef<boolean>(false);
  const hasPendingRawInputRef = useRef<boolean>(false);

  const draftChanges = useMemo(
    () => formatAturanChangesSummary(savedRules, draftRules),
    [savedRules, draftRules],
  );
  const hasDirtyChanges = draftChanges.length > 0;
  const isQueueLocked = statusKunci.terkunci;
  const validation = useMemo(
    () => validateAturanStatusUsia(draftRules),
    [draftRules],
  );
  const hasPendingRawInput = Object.keys(rawBatasAtas).length > 0;
  const invalidRawInputCodes = useMemo(() => {
    return Object.entries(rawBatasAtas)
      .filter(([kode, raw]) => {
        if (raw === undefined) return false;
        const trimmed = raw.trim();
        if (trimmed === "" || !/^\d+$/.test(trimmed)) return true;
        const parsed = parseInt(trimmed, 10);
        if (!Number.isInteger(parsed)) return true;
        const k = kode as KodeStatusUsia;
        if (k === "Apras") {
          const rule = draftRules.find((r) => r.kode === "Apras");
          return !rule || rule.batas_atas !== parsed;
        }
        const range = getBatasAtasAllowedRange(draftRules, k);
        if (range && (parsed < range.min || parsed > range.max)) return true;
        return false;
      })
      .map(([kode]) => kode as KodeStatusUsia);
  }, [rawBatasAtas, draftRules]);
  const hasPendingInputError = invalidRawInputCodes.length > 0;
  const isEditorValid = validation.valid && !hasPendingInputError;
  const ambangDraft = useMemo(() => getAmbangUsia(draftRules), [draftRules]);
  const perubahanLintasForm = useMemo(
    () => detectPerubahanLintasForm(savedRules, draftRules),
    [savedRules, draftRules],
  );
  const dampakLintasForm = previewData?.dampak_lintas_form ?? null;
  const isCrossFormChange = Boolean(
    perubahanLintasForm.ada_perubahan_lintas_form ||
      dampakLintasForm?.ada_perubahan_lintas_form,
  );
  const isDefaultDraft = useMemo(() => {
    const def = cloneDefaultAturanStatusUsia();
    return formatAturanChangesSummary(def, draftRules).length === 0;
  }, [draftRules]);

  savedRulesRef.current = savedRules;
  hasDirtyChangesRef.current = hasDirtyChanges;
  hasPendingRawInputRef.current = hasPendingRawInput;

  const lockTooltip = isQueueLocked
    ? statusKunci.pesan ??
      `Dikunci karena masih ada ${statusKunci.jumlah_antrean_aktif} antrean aktif hari ini.`
    : undefined;

  // ── Fetch Overview ──
  const fetchOverview = useCallback(async (isBackground = false) => {
    if (
      isBackground &&
      typeof navigator !== "undefined" &&
      navigator.onLine === false
    ) {
      setIsOnline(false);
      return;
    }

    safeAbortController(overviewAbortRef.current);
    const controller = new AbortController();
    overviewAbortRef.current = controller;

    try {
      setIsSyncing(true);
      const res = await fetchClient("/api/bidan/master-warga/status-usia", {
        cache: "no-store",
        retries: isBackground ? 0 : 1,
        timeoutMs: 15_000,
        signal: controller.signal,
        errorContext: "StatusUsia.fetchOverview",
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const json = await readJsonSafely<{
        success?: boolean;
        data?: StatusUsiaOverview;
      }>(res);
      if (controller.signal.aborted) return;

      if (json?.success && json.data) {
        const data = json.data;
        setSavedRules(cloneAturanStatusUsia(data.aturan));
        // Jangan menimpa draft atau input yang sedang diketik pengguna saat polling latar belakang
        if (
          (!hasDirtyChangesRef.current && !hasPendingRawInputRef.current) ||
          !isBackground
        ) {
          setDraftRules(cloneAturanStatusUsia(data.aturan));
          setRawBatasAtas({});
        }
        setUsingDefaultFallback(data.menggunakan_default_fallback);
        setStatusKunci(data.status_kunci);
        setBaselineCounts(data.jumlah_warga_saat_ini);
        setBaselineTotalAktif(data.total_warga_aktif);
        setBaselineStatusMedis(data.total_status_medis_dikecualikan);
        setRiwayat(data.riwayat);
      }

      setIsOnline(true);
      setLastSyncTime(formatWibClock());
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err)) return;
      setIsOnline(false);
    } finally {
      if (overviewAbortRef.current === controller) {
        overviewAbortRef.current = null;
        setIsSyncing(false);
      }
    }
  }, []);

  // ── Fetch Preview Impact (debounced on draft or preview filters change) ──
  const fetchPreview = useCallback(async () => {
    if (!validation.valid) {
      setPreviewData(null);
      return;
    }

    safeAbortController(previewAbortRef.current);
    const controller = new AbortController();
    previewAbortRef.current = controller;

    try {
      setIsPreviewLoading(true);
      setPreviewError(null);

      const res = await fetchClient(
        "/api/bidan/master-warga/status-usia/preview",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            aturan: serializeRulesForPayload(draftRules),
            rw: previewRw || undefined,
            rt: previewRt || undefined,
            domisili:
              previewDomisili !== "Semua Domisili"
                ? previewDomisili
                : undefined,
          }),
          retries: 0,
          timeoutMs: 15_000,
          signal: controller.signal,
          errorContext: "StatusUsia.fetchPreview",
        },
      );

      const json = await readJsonSafely<{
        success?: boolean;
        data?: StatusUsiaPreviewResult;
        error?: string;
      }>(res);
      if (controller.signal.aborted) return;

      if (!res.ok || !json?.success || !json.data) {
        setPreviewError(
          json?.error ?? "Gagal menghitung pratinjau dampak perubahan.",
        );
        return;
      }

      setPreviewData(json.data);
      setStatusKunci(json.data.status_kunci);
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err)) return;
      setPreviewError("Tidak dapat terhubung ke server untuk pratinjau dampak.");
    } finally {
      if (previewAbortRef.current === controller) {
        previewAbortRef.current = null;
        setIsPreviewLoading(false);
      }
    }
  }, [draftRules, previewRw, previewRt, previewDomisili, validation.valid]);

  const handlePreviewRwChange = useCallback(
    (nextRw: string) => {
      setPreviewRw(nextRw);
      if (!previewRt) return;
      const validRts = buildRtFilterOptions(wilayahOptions, nextRw);
      if (!validRts.some((opt) => opt.value === previewRt)) {
        setPreviewRt("");
      }
    },
    [previewRt, wilayahOptions],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPreview();
    }, 220);
    return () => {
      clearTimeout(timer);
      safeAbortController(previewAbortRef.current);
    };
  }, [fetchPreview]);

  // ── Adaptive Polling untuk Status Kunci Antrean Real-Time ──
  useEffect(() => {
    setLastSyncTime(formatWibClock());

    const interval = setInterval(() => {
      if (typeof document !== "undefined" && !document.hidden) {
        fetchOverview(true);
      }
    }, POLLING_STATUS_USIA_MS);

    const handleOnline = () => {
      setIsOnline(true);
      fetchOverview(true);
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      clearInterval(interval);
      safeAbortController(overviewAbortRef.current);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [fetchOverview]);

  const handleManualSync = useCallback(() => {
    fetchOverview(false);
  }, [fetchOverview]);

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-status-usia",
    connectionText: isOnline
      ? isQueueLocked
        ? `Tersinkron — Terkunci (${statusKunci.jumlah_antrean_aktif} antrean aktif).`
        : "Tersinkron dengan aturan Status Usia terbaru."
      : "Terputus — Menyambungkan ulang...",
    isLoading: isSyncing,
    isOnline,
    lastSyncTime,
    onRefresh: handleManualSync,
  });

  // ── Handlers ──
  const handleChangeBatasAtas = (kode: KodeStatusUsia, rawValue: string) => {
    if (isQueueLocked) return;
    setFeedback(null);
    setRawBatasAtas((prev) => ({
      ...prev,
      [kode]: rawValue,
    }));

    const trimmed = rawValue.trim();
    if (trimmed === "" || !/^\d+$/.test(trimmed)) return;
    const parsed = parseInt(trimmed, 10);
    if (!Number.isInteger(parsed)) return;

    if (kode === "Apras") {
      setDraftRules((prev) => applyBatasAtasDraft(prev, kode, parsed));
      return;
    }

    // Untuk kategori non-Apras, jangan langsung clamp saat masih mengetik angka multi-digit
    const range = getBatasAtasAllowedRange(draftRules, kode);
    if (range && parsed >= range.min && parsed <= range.max) {
      setDraftRules((prev) => applyBatasAtasDraft(prev, kode, parsed));
    }
  };

  const handleBlurBatasAtas = (kode: KodeStatusUsia) => {
    const raw = rawBatasAtas[kode];
    if (raw === undefined) return;

    setRawBatasAtas((prev) => {
      if (prev[kode] === undefined) return prev;
      const next = { ...prev };
      delete next[kode];
      return next;
    });

    const trimmed = raw.trim();
    if (trimmed === "" || !/^\d+$/.test(trimmed)) return;
    const parsed = parseInt(trimmed, 10);
    if (!Number.isInteger(parsed)) return;

    setDraftRules((prev) => applyBatasAtasDraft(prev, kode, parsed));
  };

  const handleStepBatasAtas = (kode: KodeStatusUsia, delta: number) => {
    if (isQueueLocked) return;
    const rule = draftRules.find((r) => r.kode === kode);
    if (!rule || rule.batas_atas === null) return;
    setFeedback(null);
    setRawBatasAtas({});
    setDraftRules((prev) =>
      applyBatasAtasDraft(prev, kode, rule.batas_atas! + delta, {
        snapAprasToMultiple12: kode === "Apras",
      }),
    );
  };

  const handleOpenSaveFlow = () => {
    if (
      isQueueLocked ||
      !hasDirtyChanges ||
      !isEditorValid ||
      isSaving
    ) {
      return;
    }
    setCrossFormAck(false);
    setConfirmStep(1);
  };

  const handleCloseConfirmModals = () => {
    if (isSaving) return;
    setConfirmStep(0);
    setCrossFormAck(false);
  };

  const handleResetDraft = () => {
    setFeedback(null);
    setConfirmStep(0);
    setCrossFormAck(false);
    setRawBatasAtas({});
    setDraftRules(cloneAturanStatusUsia(savedRulesRef.current));
  };

  const handleLoadDefaultIlp = () => {
    if (isQueueLocked) return;
    setFeedback(null);
    setRawBatasAtas({});
    setDraftRules(cloneDefaultAturanStatusUsia());
  };

  const handleConfirmSave = async (konfirmasiLintasForm: boolean) => {
    if (
      isQueueLocked ||
      !hasDirtyChanges ||
      !isEditorValid ||
      isSaving
    ) {
      return;
    }
    if (isCrossFormChange && !konfirmasiLintasForm) {
      setConfirmStep(2);
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    try {
      const res = await fetchClient("/api/bidan/master-warga/status-usia", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aturan: serializeRulesForPayload(draftRules),
          konfirmasi_lintas_form: konfirmasiLintasForm,
        }),
        retries: 0,
        timeoutMs: 25_000,
        errorContext: "StatusUsia.save",
      });

      const json = await readJsonSafely<{
        success?: boolean;
        error?: string;
        code?: string;
        jumlah_antrean_aktif?: number;
        data?: {
          changed: boolean;
          aturan: AturanStatusUsiaItem[];
          jumlah_warga_dampak: number;
          jumlah_snapshot_disinkronkan: number;
          status_kunci: StatusKunciAntreanAktif;
          riwayat_entry: RiwayatAturanStatusUsiaItem | null;
        };
      }>(res);

      if (!res.ok || !json?.success || !json.data) {
        if (res.status === 409 || json?.code === "QUEUE_ACTIVE_LOCK") {
          setConfirmStep(0);
          setCrossFormAck(false);
          await fetchOverview(false);
          setFeedback({
            type: "error",
            message:
              json?.error ??
              "Pengaturan sedang dikunci karena ada antrean aktif hari ini.",
          });
          return;
        }
        if (res.status === 400 && json?.code === "CROSS_FORM_CONFIRMATION_REQUIRED") {
          setCrossFormAck(false);
          setConfirmStep(2);
          return;
        }
        setFeedback({
          type: "error",
          message:
            json?.error ?? "Gagal menyimpan perubahan aturan Status Usia.",
        });
        setConfirmStep(0);
        setCrossFormAck(false);
        return;
      }

      setConfirmStep(0);
      setCrossFormAck(false);
      setRawBatasAtas({});
      setSavedRules(cloneAturanStatusUsia(json.data.aturan));
      setDraftRules(cloneAturanStatusUsia(json.data.aturan));
      setUsingDefaultFallback(false);
      setStatusKunci(json.data.status_kunci);

      const syncNote =
        json.data.jumlah_snapshot_disinkronkan > 0
          ? ` ${json.data.jumlah_snapshot_disinkronkan} data snapshot bulan berjalan ikut disinkronkan.`
          : "";

      setFeedback({
        type: "success",
        message: `Aturan Status Usia berhasil disimpan (${json.data.jumlah_warga_dampak} warga aktif terdampak).${syncNote}`,
      });

      await fetchOverview(false);
    } catch {
      setConfirmStep(0);
      setCrossFormAck(false);
      setFeedback({
        type: "error",
        message: "Terjadi gangguan jaringan saat menyimpan aturan Status Usia.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  // ── Derived display values ──
  const visibleRules = useMemo(
    () => draftRules.filter((rule) => matchesGroupFilter(rule, activeGroup)),
    [draftRules, activeGroup],
  );
  const selectedGroupLabel =
    GROUP_FILTER_OPTIONS.find((opt) => opt.value === activeGroup)?.label ??
    "Semua (7)";
  const hiddenDraftChangeCount = useMemo(() => {
    if (activeGroup === "ALL") return 0;
    return draftChanges.filter((change) => {
      const rule = draftRules.find((r) => r.kode === change.kode);
      return rule ? !matchesGroupFilter(rule, activeGroup) : false;
    }).length;
  }, [activeGroup, draftChanges, draftRules]);
  const hiddenPendingInputErrorNames = useMemo(() => {
    if (activeGroup === "ALL") return [];
    return invalidRawInputCodes
      .map((kode) => draftRules.find((r) => r.kode === kode))
      .filter(
        (rule): rule is AturanStatusUsiaItem =>
          Boolean(rule) && !matchesGroupFilter(rule!, activeGroup),
      )
      .map((rule) => rule.nama);
  }, [activeGroup, invalidRawInputCodes, draftRules]);

  const displayedCountsSaatIni = previewData?.saat_ini ?? baselineCounts;
  const displayedCountsEstimasi = previewData?.estimasi ?? baselineCounts;
  const displayedDelta = previewData?.delta;
  const displayedTotalAktif =
    previewData?.total_warga_aktif ?? baselineTotalAktif;
  const displayedTotalStatusMedis =
    previewData?.total_status_medis_dikecualikan ?? baselineStatusMedis;
  const displayedTotalBerubah = previewData?.total_warga_berubah ?? 0;

  const rwFilterOptions = buildRwFilterOptions(wilayahOptions, {
    allValue: "",
    allLabel: "Semua RW",
  });
  const rtFilterOptions = buildRtFilterOptions(wilayahOptions, previewRw, {
    allValue: "",
    allLabel: "Semua RT",
  });

  const selectedPreviewRwLabel =
    rwFilterOptions.find((opt) => opt.value === previewRw)?.label ||
    (previewRw ? `RW ${previewRw}` : "Semua RW");
  const selectedPreviewRtLabel =
    rtFilterOptions.find((opt) => opt.value === previewRt)?.label ||
    (previewRt ? `RT ${previewRt}` : "Semua RT");
  const selectedPreviewDomisiliLabel =
    DOMISILI_FILTER_OPTIONS.find((opt) => opt.value === previewDomisili)?.label ||
    previewDomisili;

  const activeQueueBreakdown = useMemo(() => {
    const entries = Object.entries(statusKunci.rincian || {}).filter(
      ([, count]) => count > 0,
    );
    return entries;
  }, [statusKunci.rincian]);

  return (
    <MenuPage title={title}>
      <div className="flex flex-col space-y-4 sm:space-y-5">
        {/* ── Header Judul & Keterangan Ringkas ── */}
        <MenuHeaderCard
          icon={SlidersHorizontal}
          title="Aturan Status Usia"
          description="Pengaturan dinamis batas rentang usia 7 sasaran (Bayi hingga Lansia) beserta pratinjau dampak dan riwayat."
        />

        {/* ── 1. Banner Kondisi Operasional (Tetap di Luar Panduan) ── */}
        {(isQueueLocked || feedback || usingDefaultFallback) && (
          <div
            style={revealStyle(OP_REVEAL_DELAY.banner)}
            className="op-reveal space-y-3"
          >
            {/* Banner Kunci Antrean Aktif */}
            {isQueueLocked && (
              <div
                id="status-usia-queue-lock-banner"
                role="alert"
                className="flex flex-col sm:flex-row sm:items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900 shadow-sm"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 border border-amber-200 text-amber-700">
                  <Lock className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-sm font-semibold text-amber-900 leading-snug">
                    Pengaturan Status Usia Sementara Dikunci
                  </p>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    {statusKunci.pesan}
                  </p>
                  {activeQueueBreakdown.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {activeQueueBreakdown.map(([status, count]) => (
                        <span
                          key={status}
                          className="inline-flex items-center rounded-full border border-amber-200 bg-white/80 px-2.5 py-0.5 text-[11px] font-medium text-amber-800"
                        >
                          {status}: {count}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Banner Feedback Simpan / Error */}
            {feedback && (
              <div
                role={feedback.type === "error" ? "alert" : "status"}
                className={cn(
                  "flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs shadow-sm",
                  feedback.type === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-red-200 bg-red-50 text-red-800",
                )}
              >
                {feedback.type === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                )}
                <p className="flex-1 leading-relaxed font-medium">
                  {feedback.message}
                </p>
              </div>
            )}

            {usingDefaultFallback && (
              <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-600">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-slate-500 mt-0.5" />
                <span className="leading-snug">
                  Saat ini sistem menampilkan aturan default canonical Posyandu ILP (tabel konfigurasi belum terisi data tersimpan).
                </span>
              </div>
            )}
          </div>
        )}

        {/* ── 3. Kartu Panduan Dropdown (Default Tertutup, Berisi Garis Waktu Live & Bab 1–5) ── */}
        <div
          style={revealStyle(OP_REVEAL_DELAY.statsBase)}
          className="op-reveal"
        >
          <PanduanStatusUsia
            draftRules={draftRules}
            ambangDraft={ambangDraft}
            isValid={isEditorValid}
          />
        </div>

        {/* ── 4. Editor 7 Aturan Usia Berantai ── */}
        <section
          style={revealStyle(OP_REVEAL_DELAY.content)}
          className="op-reveal rounded-2xl border border-gray-100/90 bg-white shadow-sm overflow-hidden"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 py-3.5 border-b border-gray-100">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-700 border border-green-100">
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <h2 className="text-sm font-semibold text-gray-900 leading-snug">
                  Editor Rentang Usia Berantai
                </h2>
                <p className="text-[11px] text-gray-500 leading-snug">
                  Batas bawah otomatis mengikuti batas atas kategori sebelumnya.
                </p>
              </div>
            </div>

            <div className="flex flex-col xl:flex-row xl:items-center items-stretch md:items-end gap-2.5 w-full md:w-auto shrink-0">
              {hasDirtyChanges && (
                <span className="inline-flex items-center gap-1 self-start md:self-end xl:self-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-medium text-amber-800 whitespace-normal leading-snug">
                  {draftChanges.length} kategori berubah (belum disimpan)
                </span>
              )}

              {/* Dropdown lokal bergaya CenteredFilterSelect dengan wrap teks penuh (anti-truncate) */}
              <div className="flex flex-col space-y-1 w-full md:w-auto md:min-w-[276px] shrink-0">
                <label
                  htmlFor="status-usia-group-filter"
                  className="flex items-center justify-center gap-1.5 text-xs font-medium text-gray-500 text-center w-full"
                >
                  <Filter
                    className="h-3.5 w-3.5 text-gray-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Kelompok Sasaran</span>
                </label>

                <div className="group relative w-full min-w-0">
                  <div
                    title={selectedGroupLabel}
                    className={cn(
                      "flex items-center justify-center h-auto min-h-9 w-full rounded-lg border border-gray-200 bg-white px-7 py-1.5 text-xs font-roboto font-medium text-gray-800 text-center whitespace-normal break-words leading-snug pointer-events-none transition-all duration-200 ease-in-out",
                      "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                      activeGroup !== "ALL" &&
                        "border-green-200 bg-green-50/30 text-green-800",
                    )}
                  >
                    <span className="whitespace-normal break-words leading-snug">
                      {selectedGroupLabel}
                    </span>
                  </div>

                  <ChevronDown
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 transition-colors z-10",
                      activeGroup !== "ALL" ? "text-green-700" : "text-gray-400",
                    )}
                  />

                  <select
                    id="status-usia-group-filter"
                    value={activeGroup}
                    aria-label="Filter kelompok sasaran usia pada editor"
                    title={selectedGroupLabel}
                    onChange={(e) => setActiveGroup(e.target.value as GroupFilter)}
                    style={GROUP_SELECT_STYLE}
                    className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                  >
                    {GROUP_FILTER_OPTIONS.map((option) => (
                      <option
                        key={option.value}
                        value={option.value}
                        className="text-center font-roboto text-xs"
                        style={GROUP_OPTION_STYLE}
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* ── Baris Indikator Ringkas Live (Opsi B) ── */}
          <div
            id="status-usia-live-indicator-strip"
            className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-gray-100 bg-slate-50/70"
          >
            {isEditorValid ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Kontinu</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-medium text-red-700">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Rentang belum valid</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] text-slate-600 tabular-nums">
              <span>Status Medis (P):</span>
              <strong className="font-semibold text-slate-900">
                {ambangDraft.statusMedisMinTahun}–{ambangDraft.statusMedisMaxTahun} thn
              </strong>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] text-slate-600 tabular-nums">
              <span>Kesehatan Jiwa:</span>
              <strong className="font-semibold text-slate-900">
                ≥ {ambangDraft.dewasaMinTahun} thn
              </strong>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] text-slate-600 tabular-nums">
              <span>SKILAS &amp; AKS:</span>
              <strong className="font-semibold text-slate-900">
                ≥ {ambangDraft.lansiaMinTahun} thn
              </strong>
            </span>
          </div>

          {/* ── Pengaman Visual saat Filter Menyembunyikan Perubahan / Input Belum Valid ── */}
          {(hiddenDraftChangeCount > 0 ||
            hiddenPendingInputErrorNames.length > 0) && (
            <div
              id="status-usia-hidden-filter-notice"
              role="status"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2 border-b border-amber-200/80 bg-amber-50/70 text-[11px] text-amber-900"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle
                  className="h-3.5 w-3.5 shrink-0 text-amber-600 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-0.5 leading-snug">
                  {hiddenDraftChangeCount > 0 && (
                    <p>
                      Ada{" "}
                      <strong className="font-semibold">
                        {hiddenDraftChangeCount} perubahan belum disimpan
                      </strong>{" "}
                      di luar filter ini.
                    </p>
                  )}
                  {hiddenPendingInputErrorNames.length > 0 && (
                    <p>
                      Ada input yang masih kosong/belum valid di luar filter ini (
                      <strong className="font-semibold">
                        {hiddenPendingInputErrorNames.join(", ")}
                      </strong>
                      ) sehingga tombol{" "}
                      <strong className="font-semibold">Simpan Perubahan</strong>{" "}
                      dinonaktifkan sementara.
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveGroup("ALL")}
                className="self-start sm:self-center shrink-0 font-semibold text-amber-800 underline underline-offset-2 hover:text-amber-950 transition-colors cursor-pointer whitespace-nowrap"
              >
                Tampilkan Semua (7)
              </button>
            </div>
          )}

          <div className="divide-y divide-gray-100">
            {visibleRules.map((rule) => {
              const Icon = KATEGORI_ICON[rule.kode];
              const allowedRange = getBatasAtasAllowedRange(draftRules, rule.kode);
              const isOpenEnded = rule.batas_atas === null;
              const isEditable =
                (rule.editable_tahap_2 ?? rule.kode !== "Lansia") && !isOpenEnded;
              const isCrossFormBoundary = CROSS_FORM_UPPER_BOUND_CODES.has(rule.kode);
              const isInputDisabled = !isEditable || isQueueLocked;
              const stepSize = allowedRange?.step ?? 1;
              const rawValueForRow = rawBatasAtas[rule.kode];
              const trimmedRaw = rawValueForRow?.trim() ?? "";
              const isRawEmpty = rawValueForRow !== undefined && trimmedRaw === "";
              const isRawNonNumeric =
                rawValueForRow !== undefined &&
                trimmedRaw !== "" &&
                !/^\d+$/.test(trimmedRaw);
              const parsedRaw =
                rawValueForRow !== undefined && !isRawEmpty && !isRawNonNumeric
                  ? parseInt(trimmedRaw, 10)
                  : null;
              const isRawOutOfRange =
                rule.kode !== "Apras" &&
                parsedRaw !== null &&
                allowedRange !== null &&
                (parsedRaw < allowedRange.min || parsedRaw > allowedRange.max);
              const isAprasInvalidStep =
                rule.kode === "Apras" &&
                rule.batas_atas !== null &&
                (rule.batas_atas + 1) % 12 !== 0;
              const isInputInvalid =
                isAprasInvalidStep || isRawEmpty || isRawNonNumeric || isRawOutOfRange;
              const countNow = displayedCountsSaatIni[rule.kode] ?? 0;
              const countEst = displayedCountsEstimasi[rule.kode] ?? 0;
              const delta = displayedDelta ? displayedDelta[rule.kode] ?? 0 : countEst - countNow;
              const unitLabel = rule.satuan === "bulan" ? "bln" : "thn";
              const inputId = `input-batas-atas-${rule.kode.toLowerCase()}`;
              const displayInputValue =
                rawValueForRow !== undefined
                  ? rawValueForRow
                  : String(rule.batas_atas);
              const crossFormHint =
                rule.kode === "Apras"
                  ? "Wajib kelipatan 12 bln dikurangi 1 (59, 71, 83) • sambung ke Anak"
                  : rule.kode === "Remaja"
                    ? "Menggeser ambang Dewasa/Lansia & Kesehatan Jiwa"
                    : rule.kode === "Dewasa"
                      ? "Menggeser batas atas Status Medis & ambang SKILAS/AKS"
                      : null;

              return (
                <div
                  key={rule.kode}
                  className={cn(
                    "grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-center px-4 py-3.5 transition-colors",
                    isOpenEnded
                      ? "bg-slate-50/50"
                      : "bg-white hover:bg-slate-50/70",
                  )}
                >
                  {/* Kolom 1: Nama & Badge Kelompok */}
                  <div className="md:col-span-4 flex items-start sm:items-center gap-3 min-w-0">
                    <div
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
                        NEUTRAL_ICON_BOX,
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-gray-900">
                          {rule.nama}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium",
                            UNIT_BADGE_STYLE[rule.satuan],
                          )}
                        >
                          {rule.satuan === "bulan" ? "Satuan Bulan" : "Satuan Tahun"}
                        </span>
                        {isCrossFormBoundary && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            <AlertTriangle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            <span>Lintas-Form</span>
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-gray-500 leading-snug break-words">
                        {rule.kluster} • {LABEL_KELOMPOK_FORM[rule.kelompok_form]}
                      </p>
                    </div>
                  </div>

                  {/* Kolom 2: Batas Bawah (Read-Only Otomatis) */}
                  <div className="md:col-span-2 flex items-center md:flex-col md:items-start justify-between gap-1">
                    <span className="text-[10.5px] font-medium text-slate-500">
                      Batas Bawah (Otomatis)
                    </span>
                    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 tabular-nums">
                      {rule.batas_bawah} {unitLabel}
                    </div>
                  </div>

                  {/* Kolom 3: Input Batas Atas */}
                  <div className="md:col-span-3 flex flex-col space-y-1">
                    <label
                      htmlFor={inputId}
                      className="text-[10.5px] font-medium text-slate-600 flex flex-wrap items-center gap-1"
                    >
                      <span>Batas Atas</span>
                      {isOpenEnded && (
                        <span className="inline-flex items-center gap-0.5 text-slate-400">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          <span>Otomatis</span>
                        </span>
                      )}
                      {isCrossFormBoundary && (
                        <span className="text-[10px] font-semibold text-amber-700">
                          (Batas Kritis)
                        </span>
                      )}
                    </label>

                    {rule.batas_atas === null ? (
                      <div
                        title="Mengikuti batas atas Dewasa + 1 secara otomatis"
                        className="inline-flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-100/80 px-3 py-1.5 text-xs font-medium text-slate-600"
                      >
                        <span>≥ {rule.batas_bawah} {unitLabel} (tanpa batas atas)</span>
                        <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      </div>
                    ) : (
                      <div
                        className="flex items-center gap-1.5"
                        title={
                          isQueueLocked
                            ? lockTooltip
                            : allowedRange
                              ? rule.kode === "Apras"
                                ? `Kelipatan 12 bln dikurangi 1 dalam rentang ${allowedRange.min}–${allowedRange.max} ${unitLabel}`
                                : `Rentang yang diizinkan: ${allowedRange.min}–${allowedRange.max} ${unitLabel}`
                              : undefined
                        }
                      >
                        <button
                          type="button"
                          aria-label={`Kurangi batas atas ${rule.nama}`}
                          disabled={
                            isInputDisabled ||
                            (allowedRange !== null && rule.batas_atas <= allowedRange.min)
                          }
                          onClick={() => handleStepBatasAtas(rule.kode, -stepSize)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-green-300 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>

                        <div className="relative flex-1 min-w-0">
                          <input
                            id={inputId}
                            type="number"
                            inputMode="numeric"
                            min={allowedRange?.min}
                            max={allowedRange?.max}
                            step={allowedRange?.step ?? 1}
                            value={displayInputValue}
                            disabled={isInputDisabled}
                            onChange={(e) =>
                              handleChangeBatasAtas(rule.kode, e.target.value)
                            }
                            onBlur={() => handleBlurBatasAtas(rule.kode)}
                            aria-invalid={isInputInvalid || undefined}
                            className={cn(
                              "h-8 w-full rounded-lg border px-2.5 pr-9 text-xs font-semibold tabular-nums transition-colors focus:outline-none",
                              isInputDisabled
                                ? "border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed"
                                : isInputInvalid
                                  ? "border-red-400 bg-red-50/40 text-red-900 focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
                                  : isCrossFormBoundary
                                    ? "border-slate-300 bg-white text-gray-900 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                                    : "border-slate-300 bg-white text-gray-900 focus:border-green-500 focus:ring-2 focus:ring-green-500/20",
                            )}
                          />
                          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10.5px] font-medium text-slate-400">
                            {unitLabel}
                          </span>
                        </div>

                        <button
                          type="button"
                          aria-label={`Tambah batas atas ${rule.nama}`}
                          disabled={
                            isInputDisabled ||
                            (allowedRange !== null && rule.batas_atas >= allowedRange.max)
                          }
                          onClick={() => handleStepBatasAtas(rule.kode, stepSize)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-green-300 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    {isOpenEnded ? (
                      <p className="text-[10px] text-slate-500 leading-snug">
                        Mengikuti batas atas Dewasa + 1 secara otomatis
                      </p>
                    ) : isRawEmpty || isRawNonNumeric ? (
                      <p className="text-[10px] font-medium text-red-600 leading-snug">
                        Masukkan angka batas atas yang valid (atau tinggalkan kolom untuk kembali ke nilai terakhir).
                      </p>
                    ) : isRawOutOfRange && allowedRange ? (
                      <p className="text-[10px] font-medium text-red-600 leading-snug">
                        Rentang aman: {allowedRange.min}–{allowedRange.max} {unitLabel}. Nilai di luar rentang akan dibatasi saat keluar dari kolom.
                      </p>
                    ) : isAprasInvalidStep ? (
                      <p className="text-[10px] font-medium text-red-600 leading-snug">
                        Harus kelipatan 12 bulan dikurangi 1 (mis. 59, 71, 83 bln).
                      </p>
                    ) : (
                      <div className="space-y-0.5">
                        {allowedRange && (
                          <p className="text-[10px] text-slate-500 tabular-nums leading-snug">
                            Rentang aman: {allowedRange.min}–{allowedRange.max} {unitLabel}
                            {rule.kode === "Apras" ? " (kelipatan 12 dikurangi 1)" : ""}
                          </p>
                        )}
                        {crossFormHint && (
                          <p className="text-[10px] text-amber-700 leading-snug">
                            {crossFormHint}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Kolom 4: Perbandingan Warga Aktif Saat Ini vs Estimasi */}
                  <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-2 pt-1 md:pt-0 border-t md:border-t-0 border-gray-100">
                    <div className="text-left md:text-right">
                      <p className="text-[10.5px] text-slate-500">
                        Warga Aktif (Sekarang → Estimasi)
                      </p>
                      <div className="flex items-center md:justify-end gap-1.5 text-xs font-semibold tabular-nums text-slate-800">
                        <span>{countNow.toLocaleString("id-ID")}</span>
                        <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden="true" />
                        <span className="text-gray-900">
                          {countEst.toLocaleString("id-ID")}
                        </span>
                      </div>
                    </div>

                    <span
                      className={cn(
                        "inline-flex min-w-[44px] items-center justify-center rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums shrink-0",
                        delta > 0
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : delta < 0
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-slate-50 text-slate-500 border-slate-200",
                      )}
                    >
                      {formatDeltaBadge(delta)}
                    </span>
                  </div>
                </div>
              );
            })}

            {/* Baris Informasi Read-Only Status Medis saat melihat Semua (7) */}
            {activeGroup === "ALL" ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center px-4 py-3 bg-slate-50/70">
                <div className="md:col-span-4 flex items-start sm:items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
                      NEUTRAL_ICON_BOX,
                    )}
                  >
                    <HeartPulse className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-bold text-gray-900 leading-snug">
                      Status Medis (Dikecualikan)
                    </p>
                    <p className="text-[11px] text-gray-500 leading-snug break-words">
                      Ibu Hamil, Ibu Nifas, Ibu Menyusui
                    </p>
                  </div>
                </div>
                <div className="md:col-span-5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700">
                    <Lock className="h-3 w-3 shrink-0 text-slate-500" aria-hidden="true" />
                    <span>
                      {ambangDraft.statusMedisMinTahun}–
                      {ambangDraft.statusMedisMaxTahun} tahun (Perempuan)
                    </span>
                  </span>
                  <span className="text-[10.5px] text-slate-500 leading-snug">
                    Batas bawah dikunci medis; atas ikut &lt; {ambangDraft.lansiaMinTahun} thn
                  </span>
                </div>
                <div className="md:col-span-3 md:text-right text-xs text-slate-700">
                  <span className="font-bold tabular-nums">
                    {displayedTotalStatusMedis.toLocaleString("id-ID")}
                  </span>{" "}
                  warga aktif dikecualikan
                </div>
              </div>
            ) : (
              <div
                id="status-usia-hidden-medis-note"
                className="flex items-start gap-2 px-4 py-2.5 bg-slate-50/60 text-[11px] text-slate-600"
              >
                <HeartPulse
                  className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5"
                  aria-hidden="true"
                />
                <p className="leading-snug">
                  Baris{" "}
                  <strong className="font-semibold text-slate-700">
                    Status Medis (Dikecualikan)
                  </strong>{" "}
                  tampil pada filter{" "}
                  <strong className="font-semibold text-slate-700">
                    Semua (7)
                  </strong>
                  . Aturan yang disimpan tetap berlaku global.
                </p>
              </div>
            )}
          </div>

          {/* ── Action Bar: Reset Draft, Kembalikan Default, Simpan ── */}
          <div className="flex flex-col gap-3 px-4 py-3.5 border-t border-gray-100 bg-gray-50/70">
            {!validation.valid && validation.errors.length > 0 && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-800"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600 mt-0.5" />
                <div className="space-y-0.5">
                  {validation.errors.map((err, idx) => (
                    <p key={idx} className="font-medium leading-snug">
                      {err}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {isCrossFormChange && isEditorValid && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 mt-0.5" />
                <p className="leading-snug">
                  <strong>Perubahan Lintas-Form terdeteksi:</strong>{" "}
                  {perubahanLintasForm.label_batas_berubah.join("; ")}. Saat menyimpan, sistem akan menampilkan konfirmasi ganda.
                </p>
              </div>
            )}

            {isQueueLocked && (
              <p className="text-[11px] font-medium text-amber-800 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>{statusKunci.pesan}</span>
              </p>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  id="btn-reset-draft-status-usia"
                  variant="outline"
                  size="sm"
                  onClick={handleResetDraft}
                  disabled={(!hasDirtyChanges && !hasPendingRawInput) || isSaving}
                  className="gap-1.5 text-gray-700"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>Reset Draft</span>
                </Button>

                <Button
                  type="button"
                  id="btn-default-ilp-status-usia"
                  variant="outline"
                  size="sm"
                  onClick={handleLoadDefaultIlp}
                  disabled={isQueueLocked || isDefaultDraft || isSaving}
                  title={
                    isQueueLocked
                      ? lockTooltip
                      : "Muat rentang usia standar Posyandu ILP ke dalam draft"
                  }
                  className="gap-1.5 text-gray-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Kembalikan ke Default Posyandu ILP</span>
                </Button>
              </div>

              <Button
                type="button"
                id="btn-simpan-status-usia"
                variant="default"
                size="sm"
                onClick={handleOpenSaveFlow}
                disabled={
                  isQueueLocked ||
                  !hasDirtyChanges ||
                  !isEditorValid ||
                  isSaving
                }
                title={
                  isQueueLocked
                    ? lockTooltip
                    : !validation.valid
                      ? validation.errors[0]
                      : hasPendingInputError
                        ? "Selesaikan pengisian angka batas atas yang masih kosong atau di luar rentang aman"
                        : !hasDirtyChanges
                          ? "Belum ada perubahan rentang usia untuk disimpan"
                          : "Simpan perubahan aturan Status Usia"
                }
                className="gap-1.5 w-full sm:w-auto justify-center"
              >
                {isSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isQueueLocked ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Simpan Perubahan</span>
              </Button>
            </div>
          </div>
        </section>

        {/* ── 5. Panel Pratinjau Dampak (Filter RW/Domisili Opsional Khusus Panel Ini) ── */}
        <section className="rounded-2xl border border-gray-100/90 bg-white p-4 shadow-sm space-y-4">
          <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3 pb-3 border-b border-gray-100">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">
                Pratinjau Dampak Perubahan
              </h2>
              <p className="text-[11px] text-gray-500">
                Filter opsional di bawah ini hanya memengaruhi simulasi pratinjau (aturan tetap berlaku global).
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 shrink-0">
              {/* Filter Domisili khusus pratinjau */}
              <CenteredFilterSelect
                id="status-usia-preview-domisili"
                label="Domisili"
                labelIcon={<Home className="h-3.5 w-3.5 text-gray-400 shrink-0" />}
                value={previewDomisili}
                onChange={setPreviewDomisili}
                options={DOMISILI_FILTER_OPTIONS}
                displayLabel={selectedPreviewDomisiliLabel}
                isActive={previewDomisili !== "Semua Domisili"}
                ariaLabel="Filter domisili untuk pratinjau dampak"
                theme="green"
                className="col-span-2 sm:col-span-1 sm:min-w-[160px]"
              />

              {/* Filter RW khusus pratinjau */}
              <CenteredFilterSelect
                id="status-usia-preview-rw"
                label="Wilayah RW"
                labelIcon={<MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />}
                value={previewRw}
                onChange={handlePreviewRwChange}
                options={rwFilterOptions}
                displayLabel={selectedPreviewRwLabel}
                isActive={previewRw !== ""}
                ariaLabel="Filter wilayah RW untuk pratinjau dampak"
                theme="green"
                className="sm:min-w-[128px]"
              />

              {/* Filter RT khusus pratinjau (Berjenjang mengikuti RW) */}
              <CenteredFilterSelect
                id="status-usia-preview-rt"
                label="Wilayah RT"
                labelIcon={<MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />}
                value={previewRt}
                onChange={setPreviewRt}
                options={rtFilterOptions}
                displayLabel={selectedPreviewRtLabel}
                isActive={previewRt !== ""}
                ariaLabel="Filter wilayah RT untuk pratinjau dampak"
                theme="green"
                className="sm:min-w-[128px]"
              />
            </div>
          </div>

          {previewError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {previewError}
            </div>
          )}

          {/* Ringkasan KPI Pratinjau */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-3">
              <p className="text-[11px] font-medium text-gray-500">
                Total Warga Aktif (Sesuai Filter)
              </p>
              <p className="text-xl font-bold text-gray-900 tabular-nums mt-0.5">
                {displayedTotalAktif.toLocaleString("id-ID")}
              </p>
            </div>
            <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-3">
              <p className="text-[11px] font-medium text-amber-700">
                Warga Berpindah Kategori
              </p>
              <p className="text-xl font-bold text-amber-900 tabular-nums mt-0.5 flex items-center gap-2">
                <span>{displayedTotalBerubah.toLocaleString("id-ID")}</span>
                {isPreviewLoading && (
                  <Loader2 className="h-4 w-4 animate-spin text-amber-600" />
                )}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <p className="text-[11px] font-medium text-slate-600">
                Status Medis Dikecualikan
              </p>
              <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                {displayedTotalStatusMedis.toLocaleString("id-ID")}
              </p>
            </div>
          </div>

          {/* Rincian Perpindahan */}
          {previewData && previewData.perpindahan.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-gray-700">
                Ringkasan Perpindahan Warga
              </p>
              <div className="flex flex-wrap gap-2">
                {previewData.perpindahan.map((item) => (
                  <span
                    key={`${item.dari}-${item.ke}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-green-200 bg-green-50 px-3 py-1 text-[11px] font-medium text-green-800"
                  >
                    <span>{item.dari}</span>
                    <ArrowRight className="h-3 w-3 text-green-600" />
                    <span>{item.ke}</span>
                    <span className="font-bold tabular-nums">
                      ({item.jumlah.toLocaleString("id-ID")} warga)
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Ringkasan Dampak Lintas-Form & Kelayakan Layanan */}
          {dampakLintasForm && (
            <div
              className={cn(
                "rounded-xl border p-3.5 space-y-3",
                dampakLintasForm.ada_perubahan_lintas_form
                  ? "border-amber-200 bg-amber-50/40"
                  : "border-gray-100 bg-gray-50/50",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-gray-800 flex items-center gap-1.5">
                  {dampakLintasForm.ada_perubahan_lintas_form && (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  )}
                  <span>Dampak Lintas-Form &amp; Kelayakan Layanan</span>
                </p>
                {dampakLintasForm.ada_perubahan_lintas_form && (
                  <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[10px] font-semibold text-amber-900">
                    Konfirmasi Ganda Wajib
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
                <div className="rounded-lg border border-gray-200 bg-white p-2.5 space-y-1">
                  <p className="font-semibold text-gray-600">Pindah Kluster (K2 ↔ K3)</p>
                  <p className="text-base font-bold text-gray-900 tabular-nums">
                    {dampakLintasForm.total_berpindah_kluster.toLocaleString("id-ID")} warga
                  </p>
                  {dampakLintasForm.perpindahan_kluster.length > 0 ? (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {dampakLintasForm.perpindahan_kluster.map((item) => (
                        <span
                          key={`${item.dari}-${item.ke}`}
                          className="inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                        >
                          {item.dari} → {item.ke}: {item.jumlah.toLocaleString("id-ID")}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[10px] text-gray-400">Tidak ada perpindahan kluster</p>
                  )}
                </div>

                <div className="rounded-lg border border-gray-200 bg-white p-2.5 space-y-1">
                  <p className="font-semibold text-gray-600">Status Medis</p>
                  <p className="text-[10px] text-gray-500 tabular-nums">
                    {dampakLintasForm.status_medis_terdampak.label_lama} →{" "}
                    {dampakLintasForm.status_medis_terdampak.label_baru}
                  </p>
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5 tabular-nums font-medium">
                    <span className="text-emerald-700">
                      +{dampakLintasForm.status_medis_terdampak.mendapat_kelayakan.toLocaleString("id-ID")} layak
                    </span>
                    <span className="text-rose-700">
                      -{dampakLintasForm.status_medis_terdampak.kehilangan_kelayakan.toLocaleString("id-ID")} keluar
                    </span>
                  </div>
                  {dampakLintasForm.status_medis_terdampak.status_medis_aktif_keluar_rentang > 0 && (
                    <p className="text-[10px] font-semibold text-red-700">
                      {dampakLintasForm.status_medis_terdampak.status_medis_aktif_keluar_rentang.toLocaleString("id-ID")} ibu berstatus aktif keluar rentang!
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-gray-200 bg-white p-2.5 space-y-1">
                  <p className="font-semibold text-gray-600">Form Kesehatan Jiwa</p>
                  <p className="text-[10px] text-gray-500 tabular-nums">
                    {dampakLintasForm.kesehatan_jiwa_terdampak.label_lama} →{" "}
                    {dampakLintasForm.kesehatan_jiwa_terdampak.label_baru}
                  </p>
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5 tabular-nums font-medium">
                    <span className="text-emerald-700">
                      +{dampakLintasForm.kesehatan_jiwa_terdampak.mendapat_kelayakan.toLocaleString("id-ID")} layak
                    </span>
                    <span className="text-rose-700">
                      -{dampakLintasForm.kesehatan_jiwa_terdampak.kehilangan_kelayakan.toLocaleString("id-ID")} keluar
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-gray-200 bg-white p-2.5 space-y-1">
                  <p className="font-semibold text-gray-600">Form SKILAS &amp; AKS</p>
                  <p className="text-[10px] text-gray-500 tabular-nums">
                    {dampakLintasForm.skilas_aks_terdampak.label_lama} →{" "}
                    {dampakLintasForm.skilas_aks_terdampak.label_baru}
                  </p>
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5 tabular-nums font-medium">
                    <span className="text-emerald-700">
                      +{dampakLintasForm.skilas_aks_terdampak.mendapat_kelayakan.toLocaleString("id-ID")} layak
                    </span>
                    <span className="text-rose-700">
                      -{dampakLintasForm.skilas_aks_terdampak.kehilangan_kelayakan.toLocaleString("id-ID")} keluar
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tabel Ringkas Delta 7 Kategori */}
          <div className="overflow-x-auto rounded-xl border border-gray-100">
            <table className="w-full min-w-[540px] text-xs">
              <thead className="bg-gray-50 text-gray-500">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">Sasaran</th>
                  <th className="px-3 py-2 text-left font-semibold">Rentang Aktif</th>
                  <th className="px-3 py-2 text-left font-semibold">Rentang Draft</th>
                  <th className="px-3 py-2 text-right font-semibold">Saat Ini</th>
                  <th className="px-3 py-2 text-right font-semibold">Estimasi</th>
                  <th className="px-3 py-2 text-right font-semibold">Delta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {URUTAN_STATUS_USIA.map((kode) => {
                  const prevRule = savedRules.find((r) => r.kode === kode)!;
                  const draftRule = draftRules.find((r) => r.kode === kode)!;
                  const changedRange =
                    prevRule.batas_bawah !== draftRule.batas_bawah ||
                    prevRule.batas_atas !== draftRule.batas_atas;
                  const currCount = displayedCountsSaatIni[kode] ?? 0;
                  const estCount = displayedCountsEstimasi[kode] ?? 0;
                  const delta = displayedDelta ? displayedDelta[kode] ?? 0 : estCount - currCount;

                  return (
                    <tr
                      key={kode}
                      className={cn(changedRange && "bg-green-50/30")}
                    >
                      <td className="px-3 py-2 font-semibold text-gray-900">
                        {draftRule.nama}
                      </td>
                      <td className="px-3 py-2 text-gray-500 tabular-nums">
                        {formatRentangUsia(prevRule, "long")}
                      </td>
                      <td
                        className={cn(
                          "px-3 py-2 tabular-nums",
                          changedRange
                            ? "font-semibold text-green-700"
                            : "text-gray-600",
                        )}
                      >
                        {formatRentangUsia(draftRule, "long")}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-gray-700">
                        {currCount.toLocaleString("id-ID")}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold text-gray-900">
                        {estCount.toLocaleString("id-ID")}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        <span
                          className={cn(
                            "inline-flex min-w-[38px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10.5px] font-bold",
                            delta > 0
                              ? "bg-emerald-50 text-emerald-700"
                              : delta < 0
                                ? "bg-rose-50 text-rose-700"
                                : "text-gray-400",
                          )}
                        >
                          {formatDeltaBadge(delta)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* ── 6. Riwayat Perubahan Aturan ── */}
        <section className="rounded-2xl border border-gray-100/90 bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center gap-2 pb-2.5 border-b border-gray-100">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gray-50 border border-gray-200 text-gray-600">
              <History className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-gray-900">
                Riwayat Perubahan Aturan
              </h2>
              <p className="text-[11px] text-gray-500">
                Catatan perubahan rentang usia, aktor, waktu WIB, dan jumlah warga terdampak.
              </p>
            </div>
          </div>

          {riwayat.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center rounded-xl border border-dashed border-gray-200 bg-gray-50/50">
              <Clock className="h-6 w-6 text-gray-400 mb-2 stroke-[1.5]" />
              <p className="text-xs font-semibold text-gray-700">
                Belum ada riwayat perubahan aturan
              </p>
              <p className="text-[11px] text-gray-400 mt-0.5">
                Setiap perubahan yang disimpan akan tercatat otomatis di sini.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {riwayat.map((entry) => (
                <div
                  key={entry.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-semibold text-gray-900 leading-relaxed">
                      {entry.ringkasan_perubahan}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-gray-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-gray-400" />
                        {formatWibDateTime(entry.diperbarui_pada)}
                      </span>
                      <span>•</span>
                      <span className="font-medium text-gray-700">
                        {entry.nama_aktor_snapshot}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-[10px] font-medium text-gray-600">
                        {entry.diubah_oleh_modul}
                      </span>
                    </div>
                  </div>
                  <span className="inline-flex items-center self-start sm:self-center shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 tabular-nums">
                    {entry.jumlah_warga_dampak.toLocaleString("id-ID")} warga terdampak
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ── Modal Konfirmasi Langkah 1: Ringkasan Perubahan ── */}
        <Modal
          isOpen={confirmStep === 1}
          onClose={handleCloseConfirmModals}
          title={
            isCrossFormChange
              ? "Konfirmasi Perubahan Status Usia (Langkah 1 dari 2)"
              : "Konfirmasi Perubahan Status Usia"
          }
          description={
            isCrossFormChange
              ? "Perubahan ini menyentuh batas lintas-form/kluster. Periksa ringkasan terlebih dahulu sebelum konfirmasi akhir."
              : "Periksa ringkasan perubahan rentang usia sebelum menyimpan."
          }
          size="md"
          hideCloseButton
          closeOnBackdropClick={false}
          closeOnEsc={false}
          footer={
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSaving}
                onClick={handleCloseConfirmModals}
              >
                Batal
              </Button>
              {isCrossFormChange ? (
                <Button
                  type="button"
                  id="btn-lanjut-konfirmasi-lintas-form"
                  variant="default"
                  size="sm"
                  disabled={isSaving || isQueueLocked}
                  onClick={() => {
                    setCrossFormAck(false);
                    setConfirmStep(2);
                  }}
                  className="gap-1.5"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Lanjut ke Konfirmasi Akhir</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  id="btn-konfirmasi-simpan-status-usia"
                  variant="default"
                  size="sm"
                  disabled={isSaving || isQueueLocked}
                  onClick={() => handleConfirmSave(false)}
                  className="gap-1.5"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-3.5 w-3.5" />
                      <span>Ya, Simpan Perubahan</span>
                    </>
                  )}
                </Button>
              )}
            </div>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-gray-100 overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 text-gray-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">Kategori</th>
                    <th className="px-3 py-2 text-left font-semibold">Sebelumnya</th>
                    <th className="px-3 py-2 text-left font-semibold">Menjadi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {draftChanges.map((change) => (
                    <tr key={change.kode}>
                      <td className="px-3 py-2 font-semibold text-gray-900">
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span>{change.nama}</span>
                          {change.lintas_form && (
                            <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-800">
                              Lintas-Form
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-gray-500 tabular-nums">
                        {change.label_lama}
                      </td>
                      <td className="px-3 py-2 font-semibold text-green-700 tabular-nums">
                        {change.label_baru}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900 space-y-1 leading-relaxed">
              <p className="font-semibold">
                {previewRw || previewRt || previewDomisili !== "Semua Domisili"
                  ? `Dampak pada filter pratinjau (${selectedPreviewDomisiliLabel}, ${selectedPreviewRwLabel}, ${selectedPreviewRtLabel}): sekitar ${(previewData?.total_warga_berubah ?? 0).toLocaleString("id-ID")} warga aktif berpindah kategori. Aturan ini akan berlaku global untuk seluruh domisili, RW & RT.`
                  : `Dampak global: sekitar ${(previewData?.total_warga_berubah ?? 0).toLocaleString("id-ID")} warga aktif akan berpindah kategori sasaran.`}
              </p>
              <p className="text-amber-800">
                Snapshot sasaran <strong>bulan berjalan</strong> akan disinkronkan secara otomatis. Arsip laporan bulan lampau tetap tidak berubah.
              </p>
            </div>
          </div>
        </Modal>

        {/* ── Modal Konfirmasi Langkah 2 (Khusus Perubahan Lintas-Form) ── */}
        <Modal
          isOpen={confirmStep === 2}
          onClose={handleCloseConfirmModals}
          title="Konfirmasi Akhir Perubahan Lintas-Form (2 dari 2)"
          description="Perubahan batas lintas-form memengaruhi jalur skrining, kewajiban tahunan, dan batas usia Status Medis."
          size="md"
          hideCloseButton
          closeOnBackdropClick={false}
          closeOnEsc={false}
          footer={
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSaving}
                onClick={() => setConfirmStep(1)}
              >
                Kembali
              </Button>
              <Button
                type="button"
                id="btn-konfirmasi-simpan-status-usia"
                variant="default"
                size="sm"
                disabled={isSaving || isQueueLocked || !crossFormAck}
                onClick={() => handleConfirmSave(true)}
                className="gap-1.5"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    <span>Konfirmasi &amp; Simpan</span>
                  </>
                )}
              </Button>
            </div>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-1.5 text-amber-950">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                Batas Kritis yang Diubah
              </p>
              <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-amber-900">
                {perubahanLintasForm.label_batas_berubah.map((lbl, i) => (
                  <li key={i}>{lbl}</li>
                ))}
              </ul>
            </div>

            {dampakLintasForm && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-2.5">
                  <p className="font-semibold text-gray-700">Berpindah Kluster (K2 ↔ K3)</p>
                  <p className="font-bold text-gray-900 tabular-nums mt-0.5">
                    {dampakLintasForm.total_berpindah_kluster.toLocaleString("id-ID")} warga
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-2.5">
                  <p className="font-semibold text-gray-700">Status Medis</p>
                  <p className="text-gray-800 tabular-nums mt-0.5">
                    +{dampakLintasForm.status_medis_terdampak.mendapat_kelayakan.toLocaleString("id-ID")} layak / -
                    {dampakLintasForm.status_medis_terdampak.kehilangan_kelayakan.toLocaleString("id-ID")} keluar
                  </p>
                  {dampakLintasForm.status_medis_terdampak.status_medis_aktif_keluar_rentang > 0 && (
                    <p className="text-[10px] font-semibold text-red-700 mt-0.5">
                      {dampakLintasForm.status_medis_terdampak.status_medis_aktif_keluar_rentang.toLocaleString("id-ID")} warga berstatus medis aktif berada di luar rentang baru.
                    </p>
                  )}
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-2.5">
                  <p className="font-semibold text-gray-700">Form Kesehatan Jiwa</p>
                  <p className="text-gray-800 tabular-nums mt-0.5">
                    +{dampakLintasForm.kesehatan_jiwa_terdampak.mendapat_kelayakan.toLocaleString("id-ID")} layak / -
                    {dampakLintasForm.kesehatan_jiwa_terdampak.kehilangan_kelayakan.toLocaleString("id-ID")} keluar
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-2.5">
                  <p className="font-semibold text-gray-700">Form SKILAS &amp; AKS</p>
                  <p className="text-gray-800 tabular-nums mt-0.5">
                    +{dampakLintasForm.skilas_aks_terdampak.mendapat_kelayakan.toLocaleString("id-ID")} layak / -
                    {dampakLintasForm.skilas_aks_terdampak.kehilangan_kelayakan.toLocaleString("id-ID")} keluar
                  </p>
                </div>
              </div>
            )}

            <label
              htmlFor="checkbox-konfirmasi-lintas-form"
              className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-white p-3 cursor-pointer hover:border-amber-300"
            >
              <input
                id="checkbox-konfirmasi-lintas-form"
                type="checkbox"
                checked={crossFormAck}
                onChange={(e) => setCrossFormAck(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-amber-600 focus:ring-amber-500"
              />
              <span className="text-[11px] text-gray-700 leading-relaxed">
                Saya memahami perubahan batas lintas-form ini langsung berlaku mulai hari ini untuk penentuan form skrining, kewajiban tahunan, dan batas usia Status Medis. Arsip laporan bulan lampau tetap tidak berubah.
              </span>
            </label>
          </div>
        </Modal>
      </div>
    </MenuPage>
  );
}
