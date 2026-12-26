"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Loader2,
  Search,
  Sparkles,
  UserCheck,
  Users,
  X,
  AlertCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";
import {
  formatKategoriKaderBadge,
  formatRwBadgeLabel,
  type KaderPetugasOption,
  type PetugasAktifClientInfo,
  type PetugasDeskModule,
} from "@/lib/petugas-format";

interface PetugasAktifApiResponse {
  module: PetugasDeskModule;
  tanggalWib: string;
  petugasAktif: PetugasAktifClientInfo | null;
  suggestedKaderId: number | null;
  suggestedSource: "rolling_tugas" | null;
  kaderOptions: KaderPetugasOption[];
}

export interface PetugasAktifContextValue {
  module: PetugasDeskModule;
  tanggalWib: string | null;
  petugasAktif: PetugasAktifClientInfo | null;
  isLoading: boolean;
  isModalOpen: boolean;
  openModal: () => void;
  closeModal: () => void;
  refreshPetugas: () => Promise<void>;
}

const PetugasAktifContext = createContext<PetugasAktifContextValue | null>(null);

export function usePetugasAktifOptional(): PetugasAktifContextValue | null {
  return useContext(PetugasAktifContext);
}

export function usePetugasAktif(): PetugasAktifContextValue {
  const ctx = useContext(PetugasAktifContext);
  if (!ctx) {
    throw new Error("usePetugasAktif harus digunakan di dalam PetugasAktifProvider.");
  }
  return ctx;
}

interface PetugasAktifProviderProps {
  module: PetugasDeskModule;
  children: ReactNode;
}

function getPreferredKategoriForModule(module: PetugasDeskModule): string | null {
  if (module === "Meja Kluster 2") return "Kader K2";
  if (module === "Meja Kluster 3") return "Kader K3";
  return null;
}

export function PetugasAktifProvider({
  module,
  children,
}: Readonly<PetugasAktifProviderProps>) {
  const [mounted, setMounted] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [tanggalWib, setTanggalWib] = useState<string | null>(null);
  const [petugasAktif, setPetugasAktif] = useState<PetugasAktifClientInfo | null>(null);
  const [suggestedKaderId, setSuggestedKaderId] = useState<number | null>(null);
  const [suggestedSource, setSuggestedSource] = useState<"rolling_tugas" | null>(null);
  const [kaderOptions, setKaderOptions] = useState<KaderPetugasOption[]>([]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedKaderId, setSelectedKaderId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [showCrossCluster, setShowCrossCluster] = useState(module === "Meja Pendaftaran");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const refreshPetugas = useCallback(async () => {
    safeAbortController(abortRef.current);
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetchClient("/api/petugas-aktif", {
        cache: "no-store",
        retries: 1,
        timeoutMs: 12_000,
        signal: controller.signal,
        errorContext: "petugas-aktif/get",
      });
      const data = await readJsonSafely<PetugasAktifApiResponse & { message?: string }>(res);
      if (controller.signal.aborted) return;

      if (!res.ok || !data) {
        setLoadError(
          extractResponseErrorMessage(data, "Gagal memuat daftar kader yang bertugas."),
        );
        return;
      }

      setTanggalWib(data.tanggalWib);
      setPetugasAktif(data.petugasAktif);
      setSuggestedKaderId(data.suggestedKaderId);
      setSuggestedSource(data.suggestedSource);
      setKaderOptions(Array.isArray(data.kaderOptions) ? data.kaderOptions : []);

      if (!data.petugasAktif) {
        // Pre-select saran Rolling Tugas hari ini bila tersedia
        setSelectedKaderId(data.suggestedKaderId ?? null);
        setShowCrossCluster(module === "Meja Pendaftaran");
        setIsModalOpen(true);
      } else {
        setSelectedKaderId(data.petugasAktif.kaderId);
      }
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err)) return;
      setLoadError(
        getFriendlyErrorMessage(
          err,
          "Gagal memuat daftar kader yang bertugas.",
          "petugas-aktif/get",
        ),
      );
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [module]);

  useEffect(() => {
    void refreshPetugas();
    return () => {
      safeAbortController(abortRef.current);
    };
  }, [refreshPetugas]);

  const openModal = useCallback(() => {
    setSubmitError(null);
    setSearchQuery("");
    setSelectedKaderId(petugasAktif?.kaderId ?? suggestedKaderId ?? null);
    setShowCrossCluster(module === "Meja Pendaftaran");
    setIsModalOpen(true);
    // Pastikan daftar kader terbaru diambil saat modal dibuka ulang
    void (async () => {
      try {
        const res = await fetchClient("/api/petugas-aktif", {
          cache: "no-store",
          retries: 1,
          timeoutMs: 12_000,
          errorContext: "petugas-aktif/refresh-on-open",
        });
        const data = await readJsonSafely<PetugasAktifApiResponse>(res);
        if (res.ok && data) {
          setTanggalWib(data.tanggalWib);
          setSuggestedKaderId(data.suggestedKaderId);
          setSuggestedSource(data.suggestedSource);
          setKaderOptions(Array.isArray(data.kaderOptions) ? data.kaderOptions : []);
          if (!petugasAktif && data.suggestedKaderId && selectedKaderId === null) {
            setSelectedKaderId(data.suggestedKaderId);
          }
        }
      } catch {
        // Diamkan error refresh latar saat daftar sebelumnya masih tersedia
      }
    })();
  }, [module, petugasAktif, selectedKaderId, suggestedKaderId]);

  const closeModal = useCallback(() => {
    // Modal hanya boleh ditutup bila petugas aktif sudah terpilih
    if (!petugasAktif) return;
    setSubmitError(null);
    setIsModalOpen(false);
  }, [petugasAktif]);

  // Kunci scroll body dan tangani tombol Escape saat modal terbuka
  useEffect(() => {
    if (!isModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 80);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && petugasAktif && !isSubmitting) {
        closeModal();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isModalOpen, petugasAktif, isSubmitting, closeModal]);

  const preferredKategori = getPreferredKategoriForModule(module);

  const suggestedKader = useMemo(
    () =>
      suggestedKaderId !== null
        ? kaderOptions.find((k) => k.id === suggestedKaderId) ?? null
        : null,
    [kaderOptions, suggestedKaderId],
  );

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const matchesSearch = (k: KaderPetugasOption) => {
      if (!q) return true;
      const rwLabel = formatRwBadgeLabel(k.rt_rw).toLowerCase();
      const katBadge = formatKategoriKaderBadge(k.kategori_kader).toLowerCase();
      return (
        k.nama_kader.toLowerCase().includes(q) ||
        k.rt_rw.toLowerCase().includes(q) ||
        rwLabel.includes(q) ||
        katBadge.includes(q)
      );
    };

    const filteredByCluster = kaderOptions.filter((k) => {
      if (!matchesSearch(k)) return false;
      if (preferredKategori && !showCrossCluster) {
        return (
          k.kategori_kader === preferredKategori ||
          k.id === suggestedKaderId ||
          k.id === selectedKaderId
        );
      }
      return true;
    });

    // Prioritaskan: (1) Saran Rolling Tugas, (2) Kategori utama meja, (3) Nama A-Z
    return filteredByCluster.sort((a, b) => {
      const aSuggested = a.id === suggestedKaderId ? 0 : 1;
      const bSuggested = b.id === suggestedKaderId ? 0 : 1;
      if (aSuggested !== bSuggested) return aSuggested - bSuggested;

      if (preferredKategori) {
        const aPref = a.kategori_kader === preferredKategori ? 0 : 1;
        const bPref = b.kategori_kader === preferredKategori ? 0 : 1;
        if (aPref !== bPref) return aPref - bPref;
      }

      return a.nama_kader.localeCompare(b.nama_kader, "id");
    });
  }, [kaderOptions, searchQuery, preferredKategori, showCrossCluster, suggestedKaderId, selectedKaderId]);

  const hiddenOtherClusterCount = useMemo(() => {
    if (!preferredKategori || showCrossCluster) return 0;
    return kaderOptions.filter(
      (k) =>
        k.kategori_kader !== preferredKategori &&
        k.id !== suggestedKaderId &&
        k.id !== selectedKaderId,
    ).length;
  }, [kaderOptions, preferredKategori, showCrossCluster, suggestedKaderId, selectedKaderId]);

  const selectedKader = useMemo(
    () =>
      selectedKaderId !== null
        ? kaderOptions.find((k) => k.id === selectedKaderId) ?? null
        : null,
    [kaderOptions, selectedKaderId],
  );

  const handleConfirm = async () => {
    if (!selectedKaderId) {
      setSubmitError("Silakan pilih nama kader yang bertugas terlebih dahulu.");
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetchClient("/api/petugas-aktif", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kaderId: selectedKaderId }),
        retries: 0,
        timeoutMs: 15_000,
        errorContext: "petugas-aktif/post",
      });
      const data = await readJsonSafely<{
        success?: boolean;
        petugasAktif?: PetugasAktifClientInfo;
        message?: string;
      }>(res);

      if (!res.ok || !data?.success || !data.petugasAktif) {
        throw new Error(
          extractResponseErrorMessage(data, "Gagal menyimpan kader yang bertugas."),
        );
      }

      setPetugasAktif(data.petugasAktif);
      setIsModalOpen(false);
    } catch (err) {
      setSubmitError(
        getFriendlyErrorMessage(
          err,
          "Gagal menyimpan kader yang bertugas.",
          "petugas-aktif/post",
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const contextValue = useMemo<PetugasAktifContextValue>(
    () => ({
      module,
      tanggalWib,
      petugasAktif,
      isLoading,
      isModalOpen,
      openModal,
      closeModal,
      refreshPetugas,
    }),
    [module, tanggalWib, petugasAktif, isLoading, isModalOpen, openModal, closeModal, refreshPetugas],
  );

  const canClose = Boolean(petugasAktif) && !isSubmitting;

  return (
    <PetugasAktifContext.Provider value={contextValue}>
      {children}

      {mounted &&
        isModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/55 p-3 sm:p-4 backdrop-blur-md animate-in fade-in duration-200"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-pilih-petugas-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && canClose) {
                closeModal();
              }
            }}
          >
            <div className="relative flex max-h-[90vh] w-full max-w-md flex-col rounded-2xl border border-gray-200 bg-white shadow-2xl animate-in zoom-in-95 duration-200 overflow-hidden">
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
                    <UserCheck className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="modal-pilih-petugas-title"
                      className="text-base font-bold text-gray-900 leading-tight"
                    >
                      Pilih Kader yang Bertugas
                    </h2>
                    <p className="mt-0.5 text-xs text-gray-500 truncate">
                      {module}
                      {tanggalWib ? ` • Shift ${tanggalWib}` : ""}
                    </p>
                  </div>
                </div>
                {canClose && (
                  <button
                    type="button"
                    onClick={closeModal}
                    aria-label="Tutup jendela pemilihan petugas"
                    className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 min-h-0">
                <p className="text-xs text-gray-600 leading-relaxed">
                  Pilih nama kader aktif yang melayani di meja ini agar setiap pencatatan otomatis tercatat atas nama petugas yang benar.
                </p>

                {/* Highlight saran Rolling Tugas hari ini */}
                {suggestedKader && suggestedSource === "rolling_tugas" && (
                  <button
                    type="button"
                    onClick={() => setSelectedKaderId(suggestedKader.id)}
                    className={cn(
                      "w-full flex items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-all",
                      selectedKaderId === suggestedKader.id
                        ? "border-emerald-300 bg-emerald-50/90 ring-1 ring-emerald-200"
                        : "border-emerald-200/80 bg-emerald-50/50 hover:bg-emerald-50",
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Sparkles className="h-4 w-4 text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                          Saran Rolling Tugas Hari Ini
                        </span>
                        <span className="block text-sm font-bold text-gray-900 truncate">
                          {suggestedKader.nama_kader}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="inline-flex items-center rounded-md bg-white border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                        {formatKategoriKaderBadge(suggestedKader.kategori_kader)}
                      </span>
                      <span className="inline-flex items-center rounded-md bg-white border border-gray-200 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
                        {formatRwBadgeLabel(suggestedKader.rt_rw)}
                      </span>
                    </div>
                  </button>
                )}

                {loadError && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <p>{loadError}</p>
                      <button
                        type="button"
                        onClick={() => void refreshPetugas()}
                        className="mt-1 font-semibold underline hover:no-underline"
                      >
                        Muat ulang daftar kader
                      </button>
                    </div>
                  </div>
                )}

                {submitError && (
                  <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                {/* Search Combobox */}
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      ref={searchInputRef}
                      id="input-cari-kader-petugas"
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari nama kader atau RW..."
                      className="pl-9 pr-8 h-10 text-sm rounded-xl"
                      autoComplete="off"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        aria-label="Hapus pencarian"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Toggle Lintas Kluster untuk Meja Kluster 2 / 3 */}
                  {preferredKategori && (
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1 text-gray-500 font-medium">
                        <Users className="h-3.5 w-3.5" />
                        {showCrossCluster
                          ? "Menampilkan seluruh kader aktif"
                          : `Diutamakan: ${preferredKategori}`}
                      </span>
                      <button
                        type="button"
                        id="btn-toggle-lintas-kluster"
                        onClick={() => setShowCrossCluster((prev) => !prev)}
                        className="font-semibold text-primary hover:underline whitespace-nowrap"
                      >
                        {showCrossCluster
                          ? `Hanya ${preferredKategori}`
                          : `Tampilkan semua (${kaderOptions.length})`}
                      </button>
                    </div>
                  )}

                  {/* Daftar Pilihan Kader Aktif */}
                  <div
                    role="listbox"
                    aria-label="Daftar kader aktif"
                    className="max-h-60 overflow-y-auto rounded-xl border border-gray-200 bg-gray-50/40 divide-y divide-gray-100"
                  >
                    {isLoading && kaderOptions.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-8 text-xs text-gray-500">
                        <Loader2 className="h-5 w-5 animate-spin text-primary mb-2" />
                        Memuat daftar kader aktif...
                      </div>
                    ) : filteredOptions.length === 0 ? (
                      <div className="py-8 px-4 text-center space-y-2">
                        <p className="text-xs font-medium text-gray-600">
                          Tidak ada kader aktif yang cocok.
                        </p>
                        {preferredKategori && !showCrossCluster && hiddenOtherClusterCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowCrossCluster(true)}
                            className="text-xs font-semibold text-primary hover:underline"
                          >
                            Cari di seluruh kader aktif lintas kluster
                          </button>
                        )}
                      </div>
                    ) : (
                      filteredOptions.map((kader) => {
                        const isSelected = selectedKaderId === kader.id;
                        const isSuggested = suggestedKaderId === kader.id;
                        const badgeKat = formatKategoriKaderBadge(kader.kategori_kader);
                        const isK3 = badgeKat === "K3";

                        return (
                          <button
                            key={kader.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              setSelectedKaderId(kader.id);
                              setSubmitError(null);
                            }}
                            className={cn(
                              "w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors",
                              isSelected
                                ? "bg-primary/10 text-gray-900"
                                : "bg-white hover:bg-gray-50 text-gray-800",
                            )}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={cn(
                                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                                  isSelected
                                    ? "border-primary bg-primary text-white"
                                    : "border-gray-300 bg-white",
                                )}
                              >
                                {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                              </span>
                              <div className="min-w-0">
                                <span className="flex items-center gap-1.5 text-sm font-semibold truncate">
                                  <span className="truncate">{kader.nama_kader}</span>
                                  {isSuggested && (
                                    <span className="inline-flex items-center rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800 shrink-0">
                                      Jadwal
                                    </span>
                                  )}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold border",
                                  isK3
                                    ? "bg-purple-50 text-purple-700 border-purple-200"
                                    : "bg-blue-50 text-blue-700 border-blue-200",
                                )}
                              >
                                {badgeKat}
                              </span>
                              <span className="inline-flex items-center rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
                                {formatRwBadgeLabel(kader.rt_rw)}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-2.5 border-t border-gray-100 bg-gray-50/70 px-5 py-3.5 shrink-0">
                <div className="min-w-0 text-[11px] text-gray-500 truncate">
                  {selectedKader ? (
                    <span>
                      Dipilih:{" "}
                      <strong className="text-gray-900">{selectedKader.nama_kader}</strong>
                    </span>
                  ) : (
                    <span>Belum ada kader dipilih</span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {canClose && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={closeModal}
                      disabled={isSubmitting}
                    >
                      Batal
                    </Button>
                  )}
                  <Button
                    id="btn-konfirmasi-petugas-aktif"
                    type="button"
                    size="sm"
                    disabled={!selectedKaderId || isSubmitting}
                    isLoading={isSubmitting}
                    loadingLabel="Menyimpan..."
                    onClick={() => void handleConfirm()}
                  >
                    Konfirmasi
                  </Button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </PetugasAktifContext.Provider>
  );
}
